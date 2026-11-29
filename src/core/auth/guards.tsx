import { Navigate, Outlet, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth, useCapabilities } from '@/core/auth/AuthProvider'
import { AppShell } from '@/components/layout/AppShell'
import { estadoPlan, planBloqueado, etiquetaPlan, puedeExportar } from '@/core/auth/plan'
import { ExportarDatos } from '@/components/plan/ExportarDatos'
import type { Capability } from '@/core/auth/capabilities'
import { Button } from '@/components/ui/Button'
import { Loader2, ShieldAlert, Clock } from 'lucide-react'
import { NAV } from '@/components/layout/nav'
import { EmptyState } from '@/components/ui/Feedback'
import { SuscripcionFlow } from '@/components/plan/SuscripcionFlow'
import { adoptarPlanDeLaCuenta, olvidarPlanElegido, planElegido } from '@/core/auth/planElegido'

function Pantalla({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-shell p-6">
      <div className="w-full max-w-md text-center">{children}</div>
    </div>
  )
}

function SinEmpresa() {
  const { cerrarSesion } = useAuth()
  return (
    <Pantalla>
      <ShieldAlert className="mx-auto mb-4 text-warning" size={40} />
      <h1 className="text-lg font-semibold text-fg">Cuenta sin empresa asignada</h1>
      <p className="mt-2 text-sm text-fg-muted">
        Un administrador general debe asignarte a una empresa antes de poder usar el sistema.
      </p>
      <Button className="mt-5" variant="secondary" onClick={() => void cerrarSesion()}>
        Cerrar sesión
      </Button>
    </Pantalla>
  )
}

function PlanBloqueado() {
  const { cerrarSesion, empresa, profile } = useAuth()
  const esPrueba = empresa?.plan === 'prueba'
  const { vence } = estadoPlan(empresa)
  return (
    <Pantalla>
      <Clock className="mx-auto mb-4 text-danger" size={40} />
      <h1 className="text-lg font-semibold text-fg">
        {esPrueba ? 'Período de prueba finalizado' : 'Suscripción vencida'}
      </h1>
      <p className="mt-2 text-sm text-fg-muted">
        {esPrueba
          ? profile?.role === 'admin'
            ? 'Tu información sigue guardada. Elige un plan y págalo abajo para seguir usando el sistema.'
            : 'Tu información sigue guardada. Pídele al administrador de tu empresa que active un plan.'
          : `El plan ${etiquetaPlan(empresa?.plan ?? 'mensual').toLowerCase()} venció${
              vence ? ` el ${vence.toLocaleDateString('es-CL')}` : ''
            } y terminaron los días de gracia. Tu información sigue guardada: al registrar el pago se reactiva al tiro.`}
      </p>
      {profile?.role === 'admin' && (
        <div className="mt-5 text-left">
          <SuscripcionFlow />
        </div>
      )}
      {profile?.role === 'admin' && empresa && puedeExportar(empresa) && (
        <details className="mt-5 rounded-xl border border-border px-4 py-3 text-left">
          <summary className="cursor-pointer text-sm font-medium text-fg">Descargar mis datos (CSV)</summary>
          <div className="mt-3">
            <ExportarDatos empresa={empresa} compacto />
          </div>
        </details>
      )}
      <Button className="mt-5" variant="secondary" onClick={() => void cerrarSesion()}>
        Cerrar sesión
      </Button>
    </Pantalla>
  )
}

export function AuthGuard() {
  const { listo, session, profile, empresa } = useAuth()
  const { can } = useCapabilities()
  const { pathname } = useLocation()

  if (!listo) {
    return (
      <Pantalla>
        <Loader2 className="mx-auto animate-spin text-accent" size={32} />
        <p className="mt-3 text-sm text-fg-muted">Cargando Mi Socio Pyme…</p>
      </Pantalla>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  if (profile?.must_change_password) return <Navigate to="/cambiar-clave" replace />
  if (profile && !profile.empresa_id && !profile.es_owner) return <SinEmpresa />
  if (planBloqueado(empresa, !!profile?.es_owner)) return <PlanBloqueado />

  // Llegó desde un botón de plan de la landing: al entrar, directo a contratarlo.
  // Solo el administrador de la empresa puede; a los demás se les olvida el plan.
  // Se decide con el perfil ya cargado: al iniciar sesión la sesión llega antes que el perfil,
  // y en ese instante se borraba el plan del propio admin.
  // El plan también viene en la cuenta (registro): sirve aunque el correo se abra en otro equipo.
  adoptarPlanDeLaCuenta(session.user.user_metadata)
  if (planElegido() && profile) {
    const puedeContratar =
      profile.role === 'admin' && !profile.es_owner && empresa?.plan !== 'dueno' && can('modulos.configuracion')
    if (!puedeContratar) olvidarPlanElegido()
    else if (pathname !== '/configuracion') return <Navigate to="/configuracion?seccion=plan" replace />
  }

  return <AppShell />
}

export function ModuloGuard({
  cap,
  children
}: {
  cap?: Capability
  children: ReactNode
}) {
  const { can } = useCapabilities()
  const { profile } = useAuth()
  const { pathname } = useLocation()
  if (!cap || can(cap)) return <>{children}</>
  // Sin permiso: nunca volver a "/" a ciegas (si el Dashboard tampoco está, quedaba en blanco).
  // El Admin general sin empresa va a su consola; el resto, al primer módulo que sí tenga.
  if (profile?.es_owner && !profile.empresa_id) return <Navigate to="/admin" replace />
  const destino = NAV.find((i) => i.to !== pathname && (!i.cap || can(i.cap)))?.to
  if (destino) return <Navigate to={destino} replace />
  if (profile?.es_owner) return <Navigate to="/admin" replace />
  return (
    <EmptyState
      icon={<ShieldAlert size={32} />}
      title="Sin módulos habilitados"
      description="Pide al administrador de tu empresa que te habilite al menos un módulo."
    />
  )
}

export { Pantalla }
export const OutletPlaceholder = Outlet
