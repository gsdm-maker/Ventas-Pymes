// ============================================================
// Mi Socio Pyme · Edge Function `registro` (pública)
// Prueba gratis sin pasar por WhatsApp: crea la empresa (prueba 15 días, nivel
// Socio Pro, asistente con tope reducido por 0032) y envía al contacto una
// la cuenta con la clave que la persona eligió en el mismo formulario, para que entre al
// tiro (la app inicia sesión con esa clave). El correo se verifica después: la cuenta nace con
// app_metadata.email_verificado=false y un enlace firmado enviado por correo lo pone en true
// (función `verificar-correo`). Sin verificar puede probar, pero no contratar un plan
// (`suscripcion`). Si eligió un plan en la landing, va en el metadato `plan_elegido`.
//
// Seguridad (endpoint sin sesión que crea cuentas):
//   - Captcha Cloudflare Turnstile obligatorio (TURNSTILE_SECRET). Sin secreto, no registra.
//   - Tope en la base (registro_permitido): 3 por IP y 2 por correo cada 24 h. La IP
//     llega en X-Real-IP, que nginx sobrescribe; se guarda solo su huella HMAC.
//   - No revela si un correo ya existe: responde lo mismo y no crea nada.
//   - Quien se registra con un correo ajeno no puede pagar ni contratar: eso exige el
//     enlace del correo (verificar-correo), que firma HMAC con la clave de servicio.
//   - CORS limitado a la app (APP_URL / APP_URLS_EXTRA).
// Aviso al dueño por Resend (RESEND_API_KEY, AVISO_REGISTRO_EMAIL); si falla, el
// registro sigue y queda en admin_auditoria.
// ============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')
const ORIGENES = [APP_URL, ...(Deno.env.get('APP_URLS_EXTRA') ?? '').split(',').map((s) => s.trim().replace(/\/$/, ''))].filter(Boolean)
const TURNSTILE_SECRET = Deno.env.get('TURNSTILE_SECRET') ?? ''
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const AVISO_EMAIL = Deno.env.get('AVISO_REGISTRO_EMAIL') ?? ''
const ENLACE_DIAS = 7
const AVISO_DESDE = Deno.env.get('AVISO_REGISTRO_DESDE') ?? 'Mi Socio Pyme <no-responder@misociopyme.cl>'

const DIAS_PRUEBA = 15
// La prueba muestra Socio Pro (igual que admin-users)
const NIVEL_PRUEBA = 'm'
const RUBROS = ['retail', 'restaurante', 'mixto']
// Espejo de NIVELES en src/core/auth/planElegido.ts
const NIVELES_PLAN = ['s', 'm', 'l']
// Espejo de MODULOS en src/core/auth/capabilities.ts
const MODULOS = [
  'dashboard', 'pos', 'mesas', 'cocina', 'salidas', 'ingreso', 'inventario', 'productos',
  'bodega', 'movimientos', 'reportes', 'usuarios', 'configuracion'
]
// Misma respuesta exista o no el correo
const RESPUESTA_OK = { ok: true, mensaje: 'Cuenta creada.' }

function cors(req: Request): Record<string, string> {
  const origen = (req.headers.get('Origin') ?? '').replace(/\/$/, '')
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(origen) ? origen : (ORIGENES[0] ?? 'null'),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin'
  }
}

function texto(valor: unknown, max: number): string {
  return String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function esEmailValido(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

/** Teléfono opcional: dígitos, espacios, + y guiones; entre 8 y 15 dígitos. */
function telefonoValido(tel: string): string | null {
  if (!tel) return ''
  if (!/^[+\d\s-]+$/.test(tel)) return null
  const digitos = tel.replace(/\D/g, '')
  return digitos.length >= 8 && digitos.length <= 15 ? tel : null
}

async function huella(valor: string): Promise<string> {
  const clave = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(SERVICE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const firma = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(valor))
  return Array.from(new Uint8Array(firma)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function captchaValido(token: string, ip: string): Promise<boolean> {
  if (!TURNSTILE_SECRET || !token) return false
  const form = new FormData()
  form.append('secret', TURNSTILE_SECRET)
  form.append('response', token)
  if (ip) form.append('remoteip', ip)
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    const data = await r.json()
    // Solo los códigos de Cloudflare (p. ej. invalid-input-response), nunca el token
    if (data?.success !== true) console.error(`registro: captcha rechazado ${JSON.stringify(data?.['error-codes'] ?? [])}`)
    return data?.success === true
  } catch {
    return false
  }
}

/** Firma del enlace de verificación. Espejo de verificar-correo. */
async function firmar(userId: string, email: string, vence: number): Promise<string> {
  return huella(`verif:${userId}:${email}:${vence}`)
}

async function enviarVerificacion(userId: string, email: string, nombre: string): Promise<void> {
  if (!RESEND_API_KEY) return
  const vence = Math.floor(Date.now() / 1000) + ENLACE_DIAS * 86400
  const firma = await firmar(userId, email, vence)
  const url = `${APP_URL}/verificar-correo?u=${encodeURIComponent(userId)}&e=${vence}&f=${firma}`
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: AVISO_DESDE,
        to: [email],
        subject: 'Confirma tu correo en Mi Socio Pyme',
        html: `<p>Hola ${escaparHtml(nombre)},</p><p>Confirma tu correo para poder activar tu plan cuando termine la prueba:</p><p><a href="${url}">Confirmar mi correo</a></p><p>El enlace dura ${ENLACE_DIAS} días. Si no creaste una cuenta, ignora este mensaje.</p>`
      })
    })
  } catch {
    console.error('registro: no se pudo enviar la verificación')
  }
}

/** Correo al titular de un correo con cuenta sin confirmar: enlace para liberarlo. */
async function enviarReclamo(userId: string, email: string): Promise<void> {
  if (!RESEND_API_KEY) return
  const vence = Math.floor(Date.now() / 1000) + ENLACE_DIAS * 86400
  const firma = await huella(`reclamo:${userId}:${email}:${vence}`)
  const url = `${APP_URL}/verificar-correo?a=liberar&u=${encodeURIComponent(userId)}&e=${vence}&f=${firma}`
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: AVISO_DESDE,
        to: [email],
        subject: 'Alguien usó tu correo en Mi Socio Pyme',
        html: `<p>Alguien intentó registrarse con este correo, que ya tiene una cuenta sin confirmar.</p><p>Si fuiste tú y quieres empezar de nuevo, libera el correo y vuelve a registrarte: <a href="${url}">Liberar mi correo</a></p><p>Si esa cuenta la creaste tú y quieres conservarla, ignora este mensaje. El enlace dura ${ENLACE_DIAS} días.</p>`
      })
    })
  } catch {
    console.error('registro: no se pudo enviar el aviso de reclamo')
  }
}

const escaparHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

async function avisarAlDueno(datos: Record<string, string>): Promise<void> {
  if (!RESEND_API_KEY || !AVISO_EMAIL) return
  const filas = Object.entries(datos)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${escaparHtml(k)}</td><td>${escaparHtml(v || '—')}</td></tr>`)
    .join('')
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: AVISO_DESDE,
        to: [AVISO_EMAIL],
        subject: `Nuevo registro: ${datos.Negocio}`,
        html: `<p>Se registró un negocio desde la landing (prueba de ${DIAS_PRUEBA} días).</p><table>${filas}</table>`
      })
    })
  } catch {
    console.error('registro: no se pudo enviar el aviso')
  }
}

Deno.serve(async (req) => {
  const headers = cors(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  if (!TURNSTILE_SECRET || !APP_URL) return json({ error: 'El registro no está disponible por ahora.' }, 503)

  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return json({ error: 'Cuerpo inválido' }, 400)
  }

  const negocio = texto(payload.negocio, 80)
  const rubro = String(payload.rubro ?? '')
  const nombre = texto(payload.nombre, 120)
  const email = texto(payload.email, 254).toLowerCase()
  const telefono = telefonoValido(texto(payload.telefono, 30))
  const clave = typeof payload.clave === 'string' ? payload.clave : ''
  const ip = (req.headers.get('X-Real-IP') ?? '').trim()
  // Plan elegido en la landing: solo se guarda en la cuenta para preseleccionarlo al entrar
  const planElegido = NIVELES_PLAN.includes(String(payload.plan)) ? String(payload.plan) : null

  if (negocio.length < 2) return json({ error: 'Escribe el nombre de tu negocio' }, 400)
  if (!RUBROS.includes(rubro)) return json({ error: 'Elige el tipo de negocio' }, 400)
  if (nombre.length < 2) return json({ error: 'Escribe tu nombre' }, 400)
  if (!esEmailValido(email)) return json({ error: 'Correo inválido' }, 400)
  if (telefono === null) return json({ error: 'Teléfono inválido' }, 400)
  if (clave.length < 8 || clave.length > 72) return json({ error: 'La contraseña debe tener entre 8 y 72 caracteres' }, 400)
  if (payload.acepta !== true) return json({ error: 'Debes aceptar la política de privacidad' }, 400)

  if (!(await captchaValido(String(payload.captcha ?? ''), ip))) {
    return json({ error: 'No pudimos verificar que no eres un robot. Inténtalo de nuevo.' }, 400)
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  const { data: permitido, error: topeErr } = await admin.rpc('registro_permitido', {
    p_ip_huella: await huella(`ip:${ip || 'sin-ip'}`),
    p_email_huella: await huella(`email:${email}`)
  })
  if (topeErr) throw topeErr
  if (!permitido) return json({ error: 'Demasiados intentos. Prueba de nuevo mañana o escríbenos.' }, 429)

  // Correo ya registrado: misma respuesta, sin crear nada (no se revela si existe)
  const { data: existente } = await admin.from('profiles').select('id').eq('email', email).maybeSingle()
  if (existente) {
    // Si esa cuenta nunca confirmó el correo, pudo crearla un tercero con una clave que solo él
    // conoce (pre-registro). Se avisa al titular del correo, que puede liberarlo (borra esa cuenta
    // sin confirmar). Solo quien recibe el correo puede hacerlo; a quien llama no se le revela nada.
    const { data: u } = await admin.auth.admin.getUserById(existente.id)
    if (u?.user?.app_metadata?.email_verificado === false) await enviarReclamo(existente.id, email)
    return json(RESPUESTA_OK)
  }

  const modulos = MODULOS.filter((m) => rubro !== 'retail' || (m !== 'mesas' && m !== 'cocina'))
  const { data: empresa, error: empErr } = await admin
    .from('empresas')
    .insert({ nombre: negocio, plan: 'prueba', prueba_hasta: null, modulos, tipo_negocio: rubro })
    .select('id')
    .single()
  if (empErr) throw empErr

  const deshacer = () => admin.from('empresas').delete().eq('id', empresa.id)
  let usuarioId = ''

  try {
    const { error: planErr } = await admin.rpc('cambiar_plan_empresa', {
      p_empresa: empresa.id, p_plan: 'prueba', p_actor: null, p_prueba_dias: DIAS_PRUEBA, p_inicio: null
    })
    if (planErr) throw planErr
    const { error: nivelErr } = await admin.rpc('aplicar_nivel', {
      p_empresa: empresa.id, p_nivel: NIVEL_PRUEBA, p_max_productos: null, p_max_ubicaciones: null, p_max_usuarios: null
    })
    if (nivelErr) throw nivelErr
    const { error: marcaErr } = await admin.from('empresas_autoregistro').insert({
      empresa_id: empresa.id, contacto_nombre: nombre, contacto_telefono: telefono || null
    })
    if (marcaErr) throw marcaErr

    const { data: invitado, error: invErr } = await admin.auth.admin.createUser({
      email,
      password: clave,
      email_confirm: true,
      app_metadata: { email_verificado: false },
      user_metadata: { nombre, must_change_password: false, ...(planElegido ? { plan_elegido: planElegido } : {}) }
    })
    if (invErr || !invitado.user) {
      await deshacer()
      // Carrera con otro registro del mismo correo: misma respuesta
      if (invErr && /already|registered|exists/i.test(invErr.message)) return json(RESPUESTA_OK)
      throw invErr ?? new Error('No se pudo crear la cuenta')
    }
    usuarioId = invitado.user.id

    const { error: profErr } = await admin
      .from('profiles')
      .update({ empresa_id: empresa.id, role: 'admin', puesto: 'admin', nombre, must_change_password: false })
      .eq('id', invitado.user.id)
    if (profErr) {
      await admin.auth.admin.deleteUser(invitado.user.id)
      throw profErr
    }
  } catch (e) {
    await deshacer()
    console.error(`registro: ${(e as Error).name}`)
    return json({ error: 'No pudimos crear tu cuenta. Inténtalo más tarde.' }, 500)
  }

  await admin.from('admin_auditoria').insert({
    actor_id: null,
    accion: 'autoregistro',
    objetivo_id: null,
    empresa_id: empresa.id,
    detalle: { nombre: negocio, tipo_negocio: rubro, admin_email: email, plan: 'prueba', prueba_dias: DIAS_PRUEBA, nivel: NIVEL_PRUEBA, plan_elegido: planElegido }
  })
  await enviarVerificacion(usuarioId, email, nombre)
  await avisarAlDueno({ Negocio: negocio, Rubro: rubro, Contacto: nombre, Correo: email, 'Teléfono': telefono })

  return json(RESPUESTA_OK)
})
