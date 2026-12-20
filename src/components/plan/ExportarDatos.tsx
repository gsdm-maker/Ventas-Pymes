import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { Empresa } from '@/core/types'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { CONJUNTOS_EXPORTACION, exportarDatos, type ConjuntoExportacion } from '@/core/data/api'
import { CONSERVAR_MESES, EXPORTAR_DIAS, estadoPlan, plazosDatos } from '@/core/auth/plan'
import { aCsv, descargarCsv, nombreArchivo } from '@/lib/csv'

const fecha = (d: Date) => d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })

/**
 * Descarga de los datos de la empresa en CSV (uno por conjunto). Para el admin de la empresa
 * (sin `empresaId`) o para el admin general desde la consola (`empresaId`, sin plazo).
 */
export function ExportarDatos({
  empresa,
  empresaId,
  compacto = false
}: {
  empresa: Pick<Empresa, 'nombre' | 'plan' | 'prueba_hasta' | 'plan_vence' | 'dias_gracia'>
  empresaId?: string
  compacto?: boolean
}) {
  const toast = useToast()
  const [bajando, setBajando] = useState<ConjuntoExportacion | null>(null)
  const estado = estadoPlan(empresa)
  const plazos = plazosDatos(empresa, estado)

  async function bajar(conjunto: ConjuntoExportacion, label: string) {
    setBajando(conjunto)
    const { filas, error } = await exportarDatos(conjunto, empresaId)
    setBajando(null)
    if (error) return toast(error, 'error')
    if (filas.length === 0) return toast(`${label}: no hay datos para descargar`, 'warning')
    const hoy = new Date().toISOString().slice(0, 10)
    descargarCsv(`${nombreArchivo(empresa.nombre)}-${conjunto}-${hoy}`, aCsv(filas))
  }

  return (
    <div className="space-y-3">
      {!compacto && (
        <p className="text-sm text-fg-body">
          Descarga tus datos en archivos CSV (se abren en Excel). Si dejas de usar el sistema, puedes descargarlos
          hasta {EXPORTAR_DIAS} días después del bloqueo y los guardamos {CONSERVAR_MESES} meses por si vuelves.
        </p>
      )}
      {estado.fase === 'bloqueado' && plazos && !empresaId && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          Puedes descargarlos hasta el {fecha(plazos.exportarHasta)}.
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {CONJUNTOS_EXPORTACION.map((c) => (
          <Button
            key={c.id}
            variant="secondary"
            size="sm"
            className="justify-start"
            disabled={bajando !== null}
            onClick={() => void bajar(c.id, c.label)}
          >
            {bajando === c.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {c.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
