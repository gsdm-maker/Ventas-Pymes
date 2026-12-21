import { supabase } from '@/core/supabase/client'

/** Recuperación de clave por correo (pantallas Login y Restablecer). */
export async function enviarRecuperacionClave(email: string, redirigirA: string): Promise<void> {
  await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: redirigirA })
}

export type Rubro = 'retail' | 'restaurante' | 'mixto'

export interface DatosRegistro {
  negocio: string
  rubro: Rubro
  nombre: string
  email: string
  telefono: string
  acepta: boolean
  captcha: string
  /** Clave elegida en el formulario: con ella la persona entra al tiro */
  clave: string
  /** Nivel elegido en la landing (s, m, l); queda guardado en la cuenta */
  plan: string | null
}

/** Prueba gratis desde la landing (función pública `registro`). Devuelve el error o null. */
export async function registrarNegocio(datos: DatosRegistro): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('registro', {
    body: { ...datos, email: datos.email.trim().toLowerCase() }
  })
  if (!error) return null
  // La función responde { error } con un mensaje para mostrar
  try {
    const cuerpo = await (error as { context?: Response }).context?.json()
    if (cuerpo?.error) return String(cuerpo.error)
  } catch {
    /* sin cuerpo legible */
  }
  return (data as { error?: string } | null)?.error ?? 'No pudimos crear tu cuenta. Inténtalo más tarde.'
}

/** Mensaje del cuerpo de error de una función, o el de respaldo. */
async function mensajeDeFuncion(error: unknown, respaldo: string): Promise<string> {
  try {
    const cuerpo = await (error as { context?: Response }).context?.json()
    if (cuerpo?.error) return String(cuerpo.error)
  } catch {
    /* sin cuerpo legible */
  }
  return respaldo
}

/** Confirma el correo con los datos del enlace que llegó por correo (función `verificar-correo`). */
export async function verificarCorreo(u: string, e: string, f: string): Promise<string | null> {
  const { error } = await supabase.functions.invoke('verificar-correo', { body: { accion: 'verificar', u, e: Number(e), f } })
  if (!error) return null
  return mensajeDeFuncion(error, 'No pudimos confirmar tu correo. Inténtalo de nuevo.')
}

/** Libera un correo con una cuenta sin confirmar que creó un tercero (enlace del correo). */
export async function liberarCorreo(u: string, e: string, f: string): Promise<string | null> {
  const { error } = await supabase.functions.invoke('verificar-correo', { body: { accion: 'liberar', u, e: Number(e), f } })
  if (!error) return null
  return mensajeDeFuncion(error, 'No pudimos liberar el correo. Inténtalo de nuevo.')
}

/** Pide otro correo de confirmación para la cuenta con sesión. */
export async function reenviarVerificacion(): Promise<string | null> {
  const { error } = await supabase.functions.invoke('verificar-correo', { body: { accion: 'reenviar' } })
  if (!error) return null
  return mensajeDeFuncion(error, 'No pudimos enviar el correo. Inténtalo más tarde.')
}

/** true si la cuenta se autorregistró y aún no confirma su correo (consulta fresca al servidor). */
export async function correoSinVerificar(): Promise<boolean> {
  const { data } = await supabase.auth.getUser()
  return data.user?.app_metadata?.email_verificado === false
}

export async function haySesionDeRecuperacion(): Promise<boolean> {
  const { data } = await supabase.auth.getSession()
  return !!data.session
}

/**
 * Guarda la clave nueva elegida desde el enlace del correo, deja de exigir el cambio al entrar
 * y cierra la sesión de recuperación (la persona vuelve a entrar con su clave).
 */
export async function guardarClaveRecuperada(clave: string): Promise<string | null> {
  const { error } = await supabase.auth.updateUser({ password: clave, data: { must_change_password: false } })
  if (error) return error.message
  const { data } = await supabase.auth.getUser()
  if (data.user) {
    await supabase.from('profiles').update({ must_change_password: false }).eq('id', data.user.id)
  }
  await supabase.auth.signOut()
  return null
}
