import { useState } from 'react'
import { Gift } from 'lucide-react'
import { aceptarOfertaRetencion, cancelarSuscripcion } from '@/core/data/api'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea } from '@/components/ui/Input'
import { useToast } from '@/components/ui/Toast'
import { formatCLP, formatFecha } from '@/lib/format'
import { CONSERVAR_MESES, EXPORTAR_DIAS } from '@/core/auth/plan'
import type { MotivoBaja, NivelPlanConfig, SuscripcionFlow } from '@/core/types'

const MOTIVOS: { valor: MotivoBaja; texto: string }[] = [
  { valor: 'precio', texto: 'Es muy caro para mi negocio' },
  { valor: 'no_uso', texto: 'No lo estoy usando lo suficiente' },
  { valor: 'faltan_funciones', texto: 'Le faltan funciones que necesito' },
  { valor: 'dificil', texto: 'Me cuesta usarlo' },
  { valor: 'otro_sistema', texto: 'Me cambio a otro sistema' },
  { valor: 'cierre', texto: 'Cierro o vendo el negocio' },
  { valor: 'temporal', texto: 'Es una pausa por temporada' },
  { valor: 'otro', texto: 'Otro motivo' }
]

const OFERTA_PORCENTAJE = 30
const OFERTA_COBROS = 2
const PALABRA = 'CANCELAR'

type Paso = 'motivo' | 'oferta' | 'confirmar'

/**
 * Cancelar en tres pasos (0034): motivo obligatorio → oferta y lo que se pierde → escribir CANCELAR.
 * La oferta (30 % por 2 cobros) solo aparece con plan mensual y si la empresa no la usó antes.
 */
export function CancelarSuscripcion({
  open,
  onClose,
  onListo,
  sus,
  plan,
  ofertaDisponible,
  empresaId
}: {
  open: boolean
  onClose: () => void
  onListo: () => void
  sus: SuscripcionFlow
  plan: NivelPlanConfig | undefined
  ofertaDisponible: boolean
  empresaId?: string
}) {
  const toast = useToast()
  const [paso, setPaso] = useState<Paso>('motivo')
  const [motivo, setMotivo] = useState<MotivoBaja | ''>('')
  const [detalle, setDetalle] = useState('')
  const [palabra, setPalabra] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const conOferta = ofertaDisponible && sus.periodo === 'mensual'
  const precio = plan?.precio_mensual ?? 0
  const precioOferta = Math.round((precio * (100 - OFERTA_PORCENTAJE)) / 100)
  const faltaDetalle = motivo === 'otro' && !detalle.trim()
  const hasta = sus.proximo_cobro ? formatFecha(sus.proximo_cobro) : 'el fin del período pagado'

  function cerrar() {
    if (ocupado) return
    setPaso('motivo')
    setMotivo('')
    setDetalle('')
    setPalabra('')
    onClose()
  }

  async function quedarme() {
    if (!motivo) return
    setOcupado(true)
    try {
      await aceptarOfertaRetencion(motivo, detalle.trim(), empresaId)
      toast(`¡Gracias por quedarte! Tus próximos ${OFERTA_COBROS} cobros tienen ${OFERTA_PORCENTAJE} % de descuento`)
      setOcupado(false)
      cerrar()
      onListo()
    } catch (e) {
      toast((e as Error).message, 'error')
      setOcupado(false)
    }
  }

  async function cancelar() {
    if (!motivo || palabra.trim().toUpperCase() !== PALABRA) return
    setOcupado(true)
    try {
      await cancelarSuscripcion(motivo, detalle.trim(), empresaId)
      toast(`Suscripción cancelada. Conservas el acceso hasta el ${hasta}`)
      setOcupado(false)
      cerrar()
      onListo()
    } catch (e) {
      toast((e as Error).message, 'error')
      setOcupado(false)
    }
  }

  const pierde = [
    plan?.max_productos == null ? 'Productos sin límite' : `Hasta ${plan.max_productos.toLocaleString('es-CL')} productos`,
    plan?.max_ubicaciones == null ? 'Locales sin límite' : `${plan.max_ubicaciones} local(es) o bodega(s)`,
    plan?.max_usuarios == null ? 'Usuarios sin límite' : `${plan.max_usuarios} usuarios`,
    'Ventas, inventario e historial al día en todos tus equipos',
    plan?.plan_ia ? 'El asistente con IA' : null
  ].filter(Boolean) as string[]

  let cuerpo
  let pie
  if (paso === 'motivo') {
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-fg-body">Antes de seguir, cuéntanos por qué. Nos ayuda a mejorar.</p>
        <Field label="Motivo" required>
          <Select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoBaja)}>
            <option value="" disabled>
              Elige un motivo
            </option>
            {MOTIVOS.map((m) => (
              <option key={m.valor} value={m.valor}>
                {m.texto}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={motivo === 'otro' ? 'Cuéntanos el motivo' : 'Comentario (opcional)'} required={motivo === 'otro'}>
          <Textarea value={detalle} maxLength={500} onChange={(e) => setDetalle(e.target.value)} />
        </Field>
      </div>
    )
    pie = (
      <>
        <Button variant="ghost" onClick={cerrar}>
          Volver
        </Button>
        <Button variant="secondary" disabled={!motivo || faltaDetalle} onClick={() => setPaso('oferta')}>
          Continuar
        </Button>
      </>
    )
  } else if (paso === 'oferta') {
    cuerpo = (
      <div className="space-y-4">
        {conOferta && (
          <div className="rounded-xl bg-accent-soft p-4 text-fg">
            <p className="flex items-center gap-2 font-semibold">
              <Gift size={18} className="text-accent" /> Quédate con {OFERTA_PORCENTAJE} % de descuento
            </p>
            <p className="mt-1 text-sm">
              Tus próximos {OFERTA_COBROS} cobros de {plan?.nombre ?? 'tu plan'} bajan de {formatCLP(precio)} a{' '}
              <strong>{formatCLP(precioOferta)}</strong> al mes. Después vuelve al precio normal y puedes cancelar cuando
              quieras.
            </p>
          </div>
        )}
        <div>
          <p className="text-sm font-medium text-fg">Si cancelas, desde el {hasta} pierdes:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-fg-body">
            {pierde.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-fg-muted">
            Tus datos se guardan {CONSERVAR_MESES} meses: si vuelves, los encuentras como los dejaste. Puedes
            descargarlos en CSV hasta {EXPORTAR_DIAS} días después del bloqueo (Configuración → Plan y suscripción).
          </p>
        </div>
      </div>
    )
    pie = (
      <>
        <Button variant="ghost" disabled={ocupado} onClick={() => setPaso('confirmar')}>
          Seguir cancelando
        </Button>
        {conOferta ? (
          <Button disabled={ocupado} onClick={() => void quedarme()}>
            {ocupado ? 'Aplicando…' : 'Quiero el descuento'}
          </Button>
        ) : (
          <Button onClick={cerrar}>Mantener mi plan</Button>
        )}
      </>
    )
  } else {
    cuerpo = (
      <div className="space-y-3">
        <p className="text-sm text-fg-body">
          No habrá más cobros. Conservas el acceso hasta el <strong>{hasta}</strong>. Para confirmar, escribe{' '}
          <strong>{PALABRA}</strong>.
        </p>
        <Input value={palabra} onChange={(e) => setPalabra(e.target.value)} autoFocus aria-label={`Escribe ${PALABRA}`} />
      </div>
    )
    pie = (
      <>
        <Button variant="ghost" disabled={ocupado} onClick={cerrar}>
          Mantener mi plan
        </Button>
        <Button
          variant="danger"
          disabled={ocupado || palabra.trim().toUpperCase() !== PALABRA}
          onClick={() => void cancelar()}
        >
          {ocupado ? 'Cancelando…' : 'Cancelar suscripción'}
        </Button>
      </>
    )
  }

  return (
    <Modal open={open} onClose={cerrar} title="Cancelar suscripción" footer={pie}>
      {cuerpo}
    </Modal>
  )
}
