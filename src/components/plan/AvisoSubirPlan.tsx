import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useAuth } from '@/core/auth/AuthProvider'
import { etiquetaNivel, siguienteNivel } from '@/lib/niveles'
import { cn } from '@/lib/cn'

/**
 * Aviso de tope del plan con el botón «Subir de plan»: lleva a Configuración → Plan, donde
 * el administrador cambia el plan en autoservicio (0033). El resto del equipo ve a quién pedirlo.
 */
export function AvisoSubirPlan({
  mensaje,
  tono = 'warning',
  className
}: {
  mensaje: string
  tono?: 'warning' | 'info'
  className?: string
}) {
  const { empresa, can } = useAuth()
  const decide = can('config.gestionar')
  const siguiente = siguienteNivel(empresa?.nivel ?? null)

  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs',
        tono === 'warning' ? 'bg-warning-soft text-warning' : 'bg-info-soft text-info',
        className
      )}
    >
      <p className="min-w-0 flex-1">{mensaje}</p>
      {decide ? (
        <Link
          to="/configuracion?seccion=plan"
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 font-medium text-on-accent hover:bg-accent-container"
        >
          {siguiente ? `Subir a ${etiquetaNivel(siguiente)}` : 'Ver planes'} <ArrowUpRight size={13} aria-hidden />
        </Link>
      ) : (
        <span className="shrink-0 font-medium">Avísale al administrador de tu empresa.</span>
      )}
    </div>
  )
}
