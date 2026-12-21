// ============================================================
// Mi Socio Pyme · Edge Function `verificar-correo`
// Confirma que el correo de una cuenta autorregistrada es de quien la creó.
//   POST {accion:'verificar', u, e, f}  (sin sesión)  → {ok}
//        u = id de la cuenta, e = vencimiento (epoch), f = firma HMAC del enlace
//   POST {accion:'reenviar'}            (con sesión)  → {ok}  máx. 1 envío cada 2 minutos
// La firma es la misma de `registro`: HMAC-SHA256 con la clave de servicio sobre
// `verif:<id>:<correo>:<vence>`. No guarda tokens: si cambia el correo o vence, no vale.
// Efecto: app_metadata.email_verificado = true. `suscripcion` lo exige para contratar.
// ============================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')
const ORIGENES = [APP_URL, ...(Deno.env.get('APP_URLS_EXTRA') ?? '').split(',').map((s) => s.trim().replace(/\/$/, ''))].filter(Boolean)
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const AVISO_DESDE = Deno.env.get('AVISO_REGISTRO_DESDE') ?? 'Mi Socio Pyme <no-responder@misociopyme.cl>'
const ENLACE_DIAS = 7
const ESPERA_REENVIO_S = 120

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

function cors(req: Request): Record<string, string> {
  const origen = (req.headers.get('Origin') ?? '').replace(/\/$/, '')
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(origen) ? origen : (ORIGENES[0] ?? 'null'),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin'
  }
}

async function huella(valor: string): Promise<string> {
  const clave = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(SERVICE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  )
  const firma = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(valor))
  return Array.from(new Uint8Array(firma)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Espejo de `firmar` en registro. */
const firmar = (userId: string, email: string, vence: number) => huella(`verif:${userId}:${email}:${vence}`)

/** Comparación en tiempo constante. */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

const escaparHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

Deno.serve(async (req) => {
  const headers = cors(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  if (!APP_URL) return json({ error: 'No disponible por ahora.' }, 503)

  let b: Record<string, unknown>
  try {
    b = await req.json()
  } catch {
    return json({ error: 'Cuerpo inválido' }, 400)
  }

  if (b.accion === 'verificar') {
    const u = String(b.u ?? '')
    const f = String(b.f ?? '')
    const vence = Number(b.e)
    const malo = () => json({ error: 'El enlace no es válido o ya venció. Pide uno nuevo desde la app.' }, 400)
    if (!/^[0-9a-f-]{36}$/i.test(u) || !Number.isFinite(vence) || vence < Date.now() / 1000) return malo()

    const { data, error } = await admin.auth.admin.getUserById(u)
    if (error || !data.user?.email) return malo()
    const esperada = await firmar(u, data.user.email.toLowerCase(), vence)
    if (!iguales(esperada, f)) return malo()

    if (data.user.app_metadata?.email_verificado !== true) {
      const { error: upErr } = await admin.auth.admin.updateUserById(u, {
        app_metadata: { ...data.user.app_metadata, email_verificado: true }
      })
      if (upErr) return json({ error: 'No pudimos confirmar tu correo. Inténtalo de nuevo.' }, 500)
    }
    return json({ ok: true })
  }

  if (b.accion === 'liberar') {
    // Enlace enviado al titular del correo cuando otra persona intentó registrarlo: borra la cuenta
    // SIN confirmar (y su empresa de prueba) para que el titular se registre con su propia clave.
    const u = String(b.u ?? '')
    const f = String(b.f ?? '')
    const vence = Number(b.e)
    const malo = () => json({ error: 'El enlace no es válido o ya venció.' }, 400)
    if (!/^[0-9a-f-]{36}$/i.test(u) || !Number.isFinite(vence) || vence < Date.now() / 1000) return malo()
    const { data, error } = await admin.auth.admin.getUserById(u)
    if (error || !data.user?.email) return malo()
    const esperada = await huella(`reclamo:${u}:${data.user.email.toLowerCase()}:${vence}`)
    if (!iguales(esperada, f)) return malo()
    // Una cuenta ya confirmada no se toca
    if (data.user.app_metadata?.email_verificado !== false) return json({ error: 'Esta cuenta ya está confirmada.' }, 409)

    const { data: perfil } = await admin.from('profiles').select('empresa_id').eq('id', u).maybeSingle()
    // Borrar el usuario cierra también sus sesiones y refresh tokens
    const { error: delErr } = await admin.auth.admin.deleteUser(u)
    if (delErr) return json({ error: 'No pudimos liberar el correo. Inténtalo de nuevo.' }, 500)
    if (perfil?.empresa_id) await admin.from('empresas').delete().eq('id', perfil.empresa_id)
    return json({ ok: true })
  }

  if (b.accion === 'reenviar') {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '')
    if (!token) return json({ error: 'No autorizado' }, 401)
    const { data: sesion, error } = await admin.auth.getUser(token)
    const user = sesion?.user
    if (error || !user?.email) return json({ error: 'Sesión inválida' }, 401)
    if (user.app_metadata?.email_verificado !== false) return json({ ok: true, yaVerificado: true })

    const ultimo = Number(user.app_metadata?.verificacion_enviada ?? 0)
    const ahora = Math.floor(Date.now() / 1000)
    if (ahora - ultimo < ESPERA_REENVIO_S) {
      return json({ error: 'Espera un par de minutos antes de pedir otro correo.' }, 429)
    }
    if (!RESEND_API_KEY) return json({ error: 'No pudimos enviar el correo ahora. Inténtalo más tarde.' }, 503)

    const email = user.email.toLowerCase()
    const vence = ahora + ENLACE_DIAS * 86400
    const url = `${APP_URL}/verificar-correo?u=${encodeURIComponent(user.id)}&e=${vence}&f=${await firmar(user.id, email, vence)}`
    const nombre = String(user.user_metadata?.nombre ?? '')
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: AVISO_DESDE,
        to: [email],
        subject: 'Confirma tu correo en Mi Socio Pyme',
        html: `<p>Hola ${escaparHtml(nombre)},</p><p>Confirma tu correo para poder activar tu plan:</p><p><a href="${url}">Confirmar mi correo</a></p><p>El enlace dura ${ENLACE_DIAS} días.</p>`
      })
    }).catch(() => null)
    if (!r?.ok) return json({ error: 'No pudimos enviar el correo ahora. Inténtalo más tarde.' }, 502)

    await admin.auth.admin.updateUserById(user.id, { app_metadata: { ...user.app_metadata, verificacion_enviada: ahora } })
    return json({ ok: true })
  }

  return json({ error: 'Acción inválida' }, 400)
})
