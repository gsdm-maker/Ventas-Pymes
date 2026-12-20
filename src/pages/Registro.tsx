import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { MailCheck, Store } from 'lucide-react'
import { useAuth } from '@/core/auth/AuthProvider'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Input'
import { registrarNegocio, type Rubro } from '@/core/data/cuenta'
import { NOMBRE_NIVEL, planElegido } from '@/core/auth/planElegido'

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? ''
const PRIVACIDAD = 'https://misociopyme.cl/privacidad'

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id?: string) => void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

/** Carga el script de Cloudflare Turnstile una sola vez. */
function cargarTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('captcha')))
    s.onerror = () => reject(new Error('captcha'))
    document.head.appendChild(s)
  })
}

/**
 * Prueba gratis sin pasar por WhatsApp. Llega desde el botón de la landing.
 * La función `registro` crea la empresa y envía un correo para definir la contraseña
 * (pantalla Restablecer).
 */
export function Registro() {
  const { session, listo } = useAuth()
  const [negocio, setNegocio] = useState('')
  const [rubro, setRubro] = useState<Rubro>('retail')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [acepta, setAcepta] = useState(false)
  const [captcha, setCaptcha] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [plan] = useState(planElegido)
  const cajaCaptcha = useRef<HTMLDivElement>(null)
  const idCaptcha = useRef<string>()

  useEffect(() => {
    if (!SITE_KEY || enviado) return
    let vivo = true
    cargarTurnstile()
      .then((t) => {
        if (!vivo || !cajaCaptcha.current) return
        idCaptcha.current = t.render(cajaCaptcha.current, {
          sitekey: SITE_KEY,
          language: 'es',
          callback: (token: string) => setCaptcha(token),
          'expired-callback': () => setCaptcha(''),
          'error-callback': () => setCaptcha('')
        })
      })
      .catch(() => setError('No se pudo cargar la verificación. Revisa tu conexión y recarga la página.'))
    return () => {
      vivo = false
      if (idCaptcha.current) window.turnstile?.remove(idCaptcha.current)
      idCaptcha.current = undefined
    }
  }, [enviado])

  if (listo && session) return <Navigate to="/" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!acepta) return setError('Debes aceptar la política de privacidad')
    if (!captcha) return setError('Completa la verificación')
    setCargando(true)
    const err = await registrarNegocio({ negocio, rubro, nombre, email, telefono, acepta, captcha, plan })
    setCargando(false)
    if (err) {
      setError(err)
      // Cada token sirve una sola vez
      setCaptcha('')
      window.turnstile?.reset(idCaptcha.current)
      return
    }
    setEnviado(true)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-shell p-6">
      <div className="w-full max-w-sm">
        <span className="mx-auto mb-4 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
          {enviado ? <MailCheck size={22} /> : <Store size={22} />}
        </span>

        {enviado ? (
          <>
            <h1 className="text-center text-xl font-semibold text-fg">Revisa tu correo</h1>
            <p className="mt-2 text-center text-sm text-fg-muted">
              Te enviamos un enlace a <strong className="text-fg">{email.trim().toLowerCase()}</strong> para
              crear tu contraseña y entrar. Si no llega en unos minutos, revisa la carpeta de spam.
            </p>
            {plan && (
              <p className="mt-2 text-center text-sm text-fg-muted">
                Al entrar te llevamos directo a activar {NOMBRE_NIVEL[plan]}, desde este u otro equipo.
              </p>
            )}
            <Link to="/login" className="mt-6 block text-center text-sm text-accent hover:underline">
              Ir a iniciar sesión
            </Link>
          </>
        ) : (
          <>
            {plan ? (
              <>
                <h1 className="text-center text-xl font-semibold text-fg">Crea tu cuenta</h1>
                <p className="mt-1 text-center text-sm text-fg-muted">
                  Elegiste <strong className="text-fg">{NOMBRE_NIVEL[plan]}</strong>. Al entrar te llevamos a activarlo;
                  mientras, tienes 15 días gratis.
                </p>
              </>
            ) : (
              <>
                <h1 className="text-center text-xl font-semibold text-fg">Prueba gratis 15 días</h1>
                <p className="mt-1 text-center text-sm text-fg-muted">Sin tarjeta. 15 días con Socio Pro desde hoy.</p>
              </>
            )}

            {!SITE_KEY && (
              <p className="mt-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs text-warning">
                El registro no está disponible por ahora. Escríbenos y te creamos la cuenta.
              </p>
            )}

            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <Field label="Nombre del negocio" required>
                <Input value={negocio} onChange={(e) => setNegocio(e.target.value)} maxLength={80} required />
              </Field>
              <Field label="Tipo de negocio" required>
                <Select value={rubro} onChange={(e) => setRubro(e.target.value as Rubro)}>
                  <option value="retail">Tienda</option>
                  <option value="restaurante">Restaurante</option>
                  <option value="mixto">Tienda y restaurante</option>
                </Select>
              </Field>
              <Field label="Tu nombre" required>
                <Input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={120} required />
              </Field>
              <Field label="Correo electrónico" required>
                <Input
                  type="email"
                  spellCheck={false}
                  autoComplete="email"
                  placeholder="tu@correo.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>
              <Field label="Teléfono" hint="Opcional, por si necesitas ayuda">
                <Input
                  type="tel"
                  autoComplete="tel"
                  placeholder="+56 9 1234 5678"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  maxLength={30}
                />
              </Field>

              <label className="flex items-start gap-2 text-xs text-fg-muted">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={acepta}
                  onChange={(e) => setAcepta(e.target.checked)}
                />
                <span>
                  Acepto la{' '}
                  <a href={PRIVACIDAD} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                    política de privacidad
                  </a>
                  .
                </span>
              </label>

              <div ref={cajaCaptcha} className="min-h-[65px]" />

              {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>}

              <Button type="submit" block size="lg" disabled={cargando || !SITE_KEY}>
                {cargando ? 'Creando tu cuenta…' : 'Empezar prueba gratis'}
              </Button>
            </form>

            <Link to="/login" className="mt-4 block text-center text-xs text-accent hover:underline">
              Ya tengo cuenta
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
