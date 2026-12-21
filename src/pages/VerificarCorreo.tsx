import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { supabase } from '@/core/supabase/client'
import { liberarCorreo, verificarCorreo } from '@/core/data/cuenta'
import { Button } from '@/components/ui/Button'

/**
 * Destino de los enlaces del correo:
 *  - «Confirmar mi correo» (se confirma al abrir)
 *  - «Liberar mi correo» (?a=liberar): borra una cuenta sin confirmar que creó otra persona con tu
 *    correo; pide un clic para que un escáner de correos no la dispare solo.
 */
export function VerificarCorreo() {
  const [params] = useSearchParams()
  const liberar = params.get('a') === 'liberar'
  const [estado, setEstado] = useState<'cargando' | 'espera' | 'ok' | 'error'>(liberar ? 'espera' : 'cargando')
  const [mensaje, setMensaje] = useState('')

  useEffect(() => {
    if (liberar) return
    let vivo = true
    verificarCorreo(params.get('u') ?? '', params.get('e') ?? '', params.get('f') ?? '').then(async (err) => {
      if (!vivo) return
      if (err) {
        setMensaje(err)
        setEstado('error')
        return
      }
      // Si ya tiene sesión en este equipo, se renueva para que vea el cambio al tiro
      await supabase.auth.refreshSession().catch(() => undefined)
      setEstado('ok')
    })
    return () => {
      vivo = false
    }
  }, [params, liberar])

  async function confirmarLiberar() {
    setEstado('cargando')
    const err = await liberarCorreo(params.get('u') ?? '', params.get('e') ?? '', params.get('f') ?? '')
    if (err) {
      setMensaje(err)
      setEstado('error')
    } else setEstado('ok')
  }

  return (
    <div className="grid min-h-screen place-items-center bg-shell p-6">
      <div className="w-full max-w-sm text-center">
        {estado === 'cargando' && <Loader2 className="mx-auto animate-spin text-accent" size={28} />}
        {estado === 'espera' && (
          <>
            <h1 className="text-xl font-semibold text-fg">Liberar tu correo</h1>
            <p className="mt-2 text-sm text-fg-muted">
              Otra persona usó tu correo para crear una cuenta que nunca se confirmó. Si la liberas, esa cuenta se borra y
              podrás registrarte con tu propia contraseña.
            </p>
            <Button className="mt-6" block onClick={confirmarLiberar}>
              Liberar mi correo
            </Button>
          </>
        )}
        {estado === 'ok' && (
          <>
            <CheckCircle2 className="mx-auto text-accent" size={32} />
            <h1 className="mt-3 text-xl font-semibold text-fg">{liberar ? 'Correo liberado' : 'Correo confirmado'}</h1>
            <p className="mt-2 text-sm text-fg-muted">
              {liberar ? 'Ya puedes registrarte de nuevo con tu correo.' : 'Ya puedes activar tu plan cuando quieras.'}
            </p>
            <Link to={liberar ? '/registro' : '/'} className="mt-6 inline-block text-sm text-accent hover:underline">
              {liberar ? 'Crear mi cuenta' : 'Ir a Mi Socio Pyme'}
            </Link>
          </>
        )}
        {estado === 'error' && (
          <>
            <XCircle className="mx-auto text-danger" size={32} />
            <h1 className="mt-3 text-xl font-semibold text-fg">No pudimos completar la acción</h1>
            <p className="mt-2 text-sm text-fg-muted">{mensaje}</p>
            <Link to="/login" className="mt-6 inline-block text-sm text-accent hover:underline">
              Iniciar sesión
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
