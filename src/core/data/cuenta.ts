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
