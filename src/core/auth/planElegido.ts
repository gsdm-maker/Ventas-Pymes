import { supabase } from '@/core/supabase/client'

/**
 * Plan elegido en la landing (botón «Quiero Socio Pro» → /registro?plan=m).
 * Se guarda en este navegador y, al registrarse, también en la cuenta (metadato `plan_elegido`
 * de la invitación), así que se respeta aunque el correo se abra en otro equipo.
 * Al entrar como administrador se le abre «Plan y suscripción» con ese plan ya marcado.
 */
const CLAVE = 'msp_plan_elegido'
let adoptando = false
const NIVELES = ['s', 'm', 'l'] as const
export type NivelElegido = (typeof NIVELES)[number]

export const NOMBRE_NIVEL: Record<NivelElegido, string> = {
  s: 'Socio',
  m: 'Socio Pro',
  l: 'Socio Pro Max'
}

const esNivel = (v: string | null): v is NivelElegido => !!v && (NIVELES as readonly string[]).includes(v)

/** Lee ?plan= de la dirección actual y lo recuerda. Se llama una vez al cargar la app. */
export function recordarPlanDeLaUrl(): void {
  const p = new URLSearchParams(window.location.search).get('plan')
  if (!esNivel(p)) return
  try {
    localStorage.setItem(CLAVE, p)
  } catch {
    /* modo privado: se elige igual en Configuración */
  }
}

export function planElegido(): NivelElegido | null {
  try {
    const p = localStorage.getItem(CLAVE)
    return esNivel(p) ? p : null
  } catch {
    return null
  }
}

/**
 * Primer ingreso de una cuenta creada desde la landing: pasa el plan guardado en la cuenta a
 * este navegador y lo borra de la cuenta (se usa una sola vez, como el de localStorage).
 */
export function adoptarPlanDeLaCuenta(metadatos: Record<string, unknown> | undefined): void {
  const p = metadatos?.plan_elegido
  if (adoptando || typeof p !== 'string') return
  adoptando = true
  if (esNivel(p) && !planElegido()) {
    try {
      localStorage.setItem(CLAVE, p)
    } catch {
      /* modo privado: se elige igual en Configuración */
    }
  }
  void supabase.auth.updateUser({ data: { plan_elegido: null } }).finally(() => {
    adoptando = false
  })
}

export function olvidarPlanElegido(): void {
  try {
    localStorage.removeItem(CLAVE)
  } catch {
    /* nada que borrar */
  }
}
