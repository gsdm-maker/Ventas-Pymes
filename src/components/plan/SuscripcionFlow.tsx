import { useCallback, useEffect, useState } from 'react'
import { CreditCard, Loader2 } from 'lucide-react'
import { useAuth } from '@/core/auth/AuthProvider'
import {
  anularCambioPlan,
  cambiarPlanSuscripcion,
  contratarSuscripcion,
  listarCobros,
  listarNiveles,
  miSuscripcion,
  ofertaRetencionUsada,
  reactivarSuscripcion
} from '@/core/data/api'
import { CancelarSuscripcion } from '@/components/plan/CancelarSuscripcion'
import { Button } from '@/components/ui/Button'
import { Badge, type Tone } from '@/components/ui/Badge'
import { Select } from '@/components/ui/Input'
import { useToast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/confirm'
import { correoSinVerificar, reenviarVerificacion } from '@/core/data/cuenta'
import { formatCLP, formatFecha } from '@/lib/format'
import { NOMBRE_NIVEL, olvidarPlanElegido, planElegido } from '@/core/auth/planElegido'
import type { CobroFlow, EstadoSuscripcion, NivelPlanConfig, SuscripcionFlow as Suscripcion } from '@/core/types'

const ESTADO: Record<EstadoSuscripcion, { texto: string; tono: Tone }> = {
  pendiente_tarjeta: { texto: 'Falta registrar la tarjeta', tono: 'warning' },
  activa: { texto: 'Cobro automático activo', tono: 'success' },
  morosa: { texto: 'Cobro rechazado', tono: 'danger' },
  cancelada: { texto: 'Cancelada', tono: 'neutral' }
}

const COBRO: Record<CobroFlow['estado'], { texto: string; tono: Tone }> = {
  pagado: { texto: 'Pagado', tono: 'success' },
  pendiente: { texto: 'Pendiente', tono: 'warning' },
  fallido: { texto: 'Rechazado', tono: 'danger' },
  anulado: { texto: 'Anulado', tono: 'neutral' }
}

/** Contratar, ver y cancelar el cobro automático de la membresía (solo administrador de la empresa). */
export function SuscripcionFlow({ empresaId }: { empresaId?: string }) {
  const { empresa } = useAuth()
  const toast = useToast()
  const confirmar = useConfirm()
  const id = empresaId ?? empresa?.id
  const [sus, setSus] = useState<Suscripcion | null>(null)
  const [cobros, setCobros] = useState<CobroFlow[]>([])
  const [niveles, setNiveles] = useState<NivelPlanConfig[]>([])
  // Si eligió un plan en la landing, viene marcado; se usa una sola vez
  const [desdeLanding] = useState(planElegido)
  const [nivel, setNivel] = useState<string>(desdeLanding ?? 's')
  const [periodo, setPeriodo] = useState<'mensual' | 'anual'>('mensual')
  const [cargando, setCargando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  // Cambio de plan con la suscripción vigente
  const [cambiando, setCambiando] = useState(false)
  const [nivelNuevo, setNivelNuevo] = useState<string>('l')
  const [periodoNuevo, setPeriodoNuevo] = useState<'mensual' | 'anual'>('mensual')
  // Retención (0034): fecha en que aceptó la oferta, o null si sigue disponible
  const [ofertaUsada, setOfertaUsada] = useState<string | null>(null)
  const [cancelando, setCancelando] = useState(false)
  // Cuenta autorregistrada con el correo sin confirmar: puede probar, pero no contratar
  const [sinVerificar, setSinVerificar] = useState(false)
  const [reenviando, setReenviando] = useState(false)

  useEffect(() => {
    void correoSinVerificar().then(setSinVerificar)
  }, [])

  async function reenviar() {
    setReenviando(true)
    const err = await reenviarVerificacion()
    setReenviando(false)
    if (err) toast(err, 'error')
    else toast('Te enviamos un correo para confirmar tu cuenta.')
  }

  const cargar = useCallback(async () => {
    if (!id) return
    const [s, c, n, o] = await Promise.all([miSuscripcion(id), listarCobros(id), listarNiveles(), ofertaRetencionUsada(id)])
    setSus(s)
    setCobros(c)
    setNiveles(n)
    setOfertaUsada(o)
    setCargando(false)
  }, [id])

  useEffect(() => {
    void cargar()
  }, [cargar])

  useEffect(() => {
    if (desdeLanding) olvidarPlanElegido()
  }, [desdeLanding])

  // Al volver de Flow: avisar el resultado y quitar el parámetro de la dirección
  useEffect(() => {
    const url = new URL(window.location.href)
    const r = url.searchParams.get('suscripcion')
    if (!r) return
    url.searchParams.delete('suscripcion')
    window.history.replaceState(null, '', url.pathname + url.search)
    if (r === 'ok') toast('Tarjeta registrada: el cobro automático quedó activo')
    else if (r === 'rechazada') toast('La tarjeta no se registró. Puedes intentarlo de nuevo.', 'warning')
    else toast('No se pudo completar el registro de la tarjeta', 'error')
    void cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const elegido = niveles.find((n) => n.nivel === nivel)
  const monto = periodo === 'anual' ? elegido?.precio_anual : elegido?.precio_mensual
  const vigente = sus && (sus.estado === 'activa' || sus.estado === 'morosa')

  async function contratar() {
    setOcupado(true)
    try {
      window.location.href = await contratarSuscripcion(nivel, periodo, empresaId)
    } catch (e) {
      toast((e as Error).message, 'error')
      setOcupado(false)
    }
  }

  /** Con la cancelación programada: vuelve a activar el cobro, con el mismo plan u otro, sin otra tarjeta. */
  async function reactivar() {
    if (!sus || !montoNuevo) return
    const fecha = sus.proximo_cobro ? formatFecha(sus.proximo_cobro) : 'el fin del período pagado'
    const ok = await confirmar({
      titulo: 'Reactivar la suscripción',
      mensaje: mismoPlan
        ? `Sigues con ${nombreNivel(nivelNuevo)}. El cobro automático vuelve desde el ${fecha} con la misma tarjeta, por ${formatCLP(montoNuevo)} ${periodoNuevo === 'anual' ? 'al año' : 'al mes'}.`
        : esSubida(nivelNuevo)
          ? `Tienes ${nombreNivel(nivelNuevo)} desde ahora. El cobro automático vuelve desde el ${fecha} con la misma tarjeta, por ${formatCLP(montoNuevo)} ${periodoNuevo === 'anual' ? 'al año' : 'al mes'}.`
          : `Sigues con ${nombreNivel(sus.nivel)} hasta el ${fecha}. Desde ese cobro pasas a ${nombreNivel(nivelNuevo)} por ${formatCLP(montoNuevo)} ${periodoNuevo === 'anual' ? 'al año' : 'al mes'}, con la misma tarjeta.`,
      accion: 'Reactivar'
    })
    if (!ok) return
    setOcupado(true)
    try {
      const r = await reactivarSuscripcion(nivelNuevo, periodoNuevo, empresaId)
      toast('Listo: el cobro automático quedó activo de nuevo')
      await cargar()
      if (r.tipo === 'subida') window.location.reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  const nombreNivel = (n: string | null | undefined) => niveles.find((x) => x.nivel === n)?.nombre ?? (NOMBRE_NIVEL as Record<string, string>)[n ?? ''] ?? n
  const ordenDe = (n: string | null | undefined) => niveles.find((x) => x.nivel === n)?.orden ?? 0
  const precioDe = (n: string | null | undefined, p: string | null | undefined) => {
    const x = niveles.find((y) => y.nivel === n)
    return (p === 'anual' ? x?.precio_anual : x?.precio_mensual) ?? null
  }

  function abrirCambio() {
    if (!sus) return
    // Propone el plan siguiente hacia arriba; si ya tiene el mayor, el anual
    const mayor = niveles.find((n) => n.orden > ordenDe(sus.nivel))
    setNivelNuevo(mayor?.nivel ?? sus.nivel)
    setPeriodoNuevo(mayor ? 'mensual' : sus.periodo === 'mensual' ? 'anual' : 'mensual')
    setCambiando(true)
  }

  // Al reactivar se propone el mismo plan que tenía
  useEffect(() => {
    if (sus?.cancela_al_vencer) {
      setNivelNuevo(sus.nivel)
      setPeriodoNuevo(sus.periodo)
    }
  }, [sus?.cancela_al_vencer, sus?.nivel, sus?.periodo])

  const esSubida = (n: string | null | undefined) => !!sus && ordenDe(n) > ordenDe(sus.nivel)
  const montoNuevo = precioDe(nivelNuevo, periodoNuevo)
  const mismoPlan = !!sus && nivelNuevo === sus.nivel && periodoNuevo === sus.periodo

  async function cambiarPlan() {
    if (!sus || !montoNuevo) return
    const subida = esSubida(nivelNuevo)
    const fecha = sus.proximo_cobro ? formatFecha(sus.proximo_cobro) : 'el próximo cobro'
    const ok = await confirmar({
      titulo: `Cambiar a ${nombreNivel(nivelNuevo)}`,
      mensaje: subida
        ? `Tienes ${nombreNivel(nivelNuevo)} desde ahora, sin costo extra este período. Desde ${fecha} el cobro automático será de ${formatCLP(montoNuevo)} ${periodoNuevo === 'anual' ? 'al año' : 'al mes'}.`
        : `Sigues con ${nombreNivel(sus.nivel)} hasta ${fecha}. Desde ese cobro pasas a ${nombreNivel(nivelNuevo)} por ${formatCLP(montoNuevo)} ${periodoNuevo === 'anual' ? 'al año' : 'al mes'}. Puedes anularlo antes de esa fecha.`,
      accion: 'Cambiar plan'
    })
    if (!ok) return
    setOcupado(true)
    try {
      const r = await cambiarPlanSuscripcion(nivelNuevo, periodoNuevo, empresaId)
      toast(r.tipo === 'subida' ? `Listo: ya tienes ${nombreNivel(nivelNuevo)}` : `Cambio programado para el ${formatFecha(r.desde)}`)
      setCambiando(false)
      await cargar()
      // La subida cambia los módulos y topes de la empresa: recargar para verlos
      if (r.tipo === 'subida') window.location.reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  async function anularCambio() {
    setOcupado(true)
    try {
      await anularCambioPlan(empresaId)
      toast('Mantienes tu plan actual')
      await cargar()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setOcupado(false)
    }
  }

  if (cargando) return <Loader2 className="animate-spin text-accent" size={18} />

  // Sin contrato o ya cancelada (o sin terminar de registrar la tarjeta): se puede contratar
  const puedeContratar = !sus || sus.estado === 'cancelada' || sus.estado === 'pendiente_tarjeta'

  return (
    <div className="space-y-3 border-t border-border pt-3">
      {sinVerificar && (
        <div className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning">
          <p>Confirma tu correo para poder activar un plan. Te enviamos un enlace al registrarte.</p>
          <Button type="button" variant="secondary" size="sm" className="mt-2" disabled={reenviando} onClick={reenviar}>
            {reenviando ? 'Enviando…' : 'Reenviar correo'}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CreditCard size={16} className="text-fg-muted" />
        <span className="text-sm font-medium text-fg">Cobro automático</span>
        {sus && <Badge tone={ESTADO[sus.estado].tono}>{ESTADO[sus.estado].texto}</Badge>}
      </div>

      {vigente && sus && (
        <div className="space-y-1 text-sm text-fg-body">
          {sus.tarjeta_ultimos4 && (
            <p>
              Tarjeta {sus.tarjeta_marca} terminada en {sus.tarjeta_ultimos4}
            </p>
          )}
          {sus.cancela_al_vencer ? (
            <p className="text-warning">
              Cancelada: no habrá más cobros{sus.proximo_cobro ? ` desde el ${formatFecha(sus.proximo_cobro)}` : ''}.
            </p>
          ) : (
            sus.proximo_cobro && <p>Próximo cobro: {formatFecha(sus.proximo_cobro)}</p>
          )}
          {sus.estado === 'morosa' && (
            <p className="text-danger">
              El último cobro fue rechazado. Flow reintenta solo; si sigue fallando, contacta a tu banco.
            </p>
          )}
          <p>
            Plan: <strong>{nombreNivel(sus.nivel)}</strong> {sus.periodo === 'anual' ? 'anual' : 'mensual'}
          </p>
          {ofertaUsada && !sus.cancela_al_vencer && Date.now() - new Date(ofertaUsada).getTime() < 75 * 86_400_000 && (
            <p className="text-success">Tienes 30 % de descuento en 2 cobros desde el {formatFecha(ofertaUsada)}.</p>
          )}

          {sus.cancela_al_vencer && sus.estado === 'activa' && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="font-medium text-fg">¿Cambiaste de opinión? Reactiva sin volver a registrar la tarjeta.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select
                  value={nivelNuevo}
                  onChange={(e) => {
                    setNivelNuevo(e.target.value)
                    if (e.target.value !== 'l') setPeriodoNuevo('mensual')
                  }}
                >
                  {niveles.map((n) => (
                    <option key={n.nivel} value={n.nivel}>
                      {n.nombre} · {formatCLP(n.precio_mensual)}/mes
                    </option>
                  ))}
                </Select>
                <Select value={periodoNuevo} onChange={(e) => setPeriodoNuevo(e.target.value as 'mensual' | 'anual')}>
                  <option value="mensual">Mensual</option>
                  {niveles.find((n) => n.nivel === nivelNuevo)?.precio_anual ? (
                    <option value="anual">Anual · {formatCLP(precioDe(nivelNuevo, 'anual') ?? 0)}</option>
                  ) : null}
                </Select>
              </div>
              <Button size="sm" onClick={() => void reactivar()} disabled={ocupado || !montoNuevo}>
                {ocupado ? 'Reactivando…' : `Reactivar${montoNuevo ? ` · ${formatCLP(montoNuevo)}` : ''}`}
              </Button>
            </div>
          )}

          {sus.nivel_siguiente && !sus.cancela_al_vencer && (
            <div className="rounded-lg bg-accent-soft px-3 py-2 text-fg">
              {esSubida(sus.nivel_siguiente) ? (
                <p>
                  Ya tienes <strong>{nombreNivel(sus.nivel_siguiente)}</strong>. Desde el{' '}
                  {formatFecha(sus.cambio_desde ?? sus.proximo_cobro ?? '')} se cobra{' '}
                  {formatCLP(precioDe(sus.nivel_siguiente, sus.periodo_siguiente) ?? 0)}.
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p>
                    Desde el {formatFecha(sus.cambio_desde ?? sus.proximo_cobro ?? '')} pasas a{' '}
                    <strong>{nombreNivel(sus.nivel_siguiente)}</strong>{' '}
                    {sus.periodo_siguiente === 'anual' ? 'anual' : 'mensual'} (
                    {formatCLP(precioDe(sus.nivel_siguiente, sus.periodo_siguiente) ?? 0)}).
                  </p>
                  <Button variant="secondary" size="sm" onClick={() => void anularCambio()} disabled={ocupado}>
                    Mantener mi plan actual
                  </Button>
                </div>
              )}
            </div>
          )}

          {sus.estado === 'activa' && !sus.cancela_al_vencer && !sus.nivel_siguiente && !cambiando && (
            <Button size="sm" onClick={abrirCambio} disabled={ocupado}>
              Cambiar de plan
            </Button>
          )}

          {cambiando && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Select
                  value={nivelNuevo}
                  onChange={(e) => {
                    setNivelNuevo(e.target.value)
                    if (e.target.value !== 'l') setPeriodoNuevo('mensual')
                  }}
                >
                  {niveles.map((n) => (
                    <option key={n.nivel} value={n.nivel}>
                      {n.nombre} · {formatCLP(n.precio_mensual)}/mes
                    </option>
                  ))}
                </Select>
                <Select value={periodoNuevo} onChange={(e) => setPeriodoNuevo(e.target.value as 'mensual' | 'anual')}>
                  <option value="mensual">Mensual</option>
                  {niveles.find((n) => n.nivel === nivelNuevo)?.precio_anual ? (
                    <option value="anual">Anual · {formatCLP(precioDe(nivelNuevo, 'anual') ?? 0)}</option>
                  ) : null}
                </Select>
              </div>
              <p className="text-xs text-fg-muted">
                {mismoPlan
                  ? 'Ya tienes ese plan.'
                  : esSubida(nivelNuevo)
                    ? 'Subir rige al tiro; el precio nuevo se cobra desde el próximo cobro.'
                    : 'Bajar o cambiar el período rige desde el próximo cobro.'}
              </p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void cambiarPlan()} disabled={ocupado || mismoPlan || !montoNuevo}>
                  {ocupado ? 'Cambiando…' : 'Cambiar plan'}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setCambiando(false)} disabled={ocupado}>
                  Volver
                </Button>
              </div>
            </div>
          )}

          {!sus.cancela_al_vencer && (
            <Button variant="ghost" size="sm" onClick={() => setCancelando(true)} disabled={ocupado}>
              Cancelar suscripción
            </Button>
          )}
          <CancelarSuscripcion
            open={cancelando}
            onClose={() => setCancelando(false)}
            onListo={() => void cargar()}
            sus={sus}
            plan={niveles.find((n) => n.nivel === sus.nivel)}
            ofertaDisponible={!ofertaUsada}
            empresaId={empresaId}
          />
        </div>
      )}

      {puedeContratar && (
        <div className="space-y-2">
          {desdeLanding && (
            <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-fg">
              Elegiste <strong>{NOMBRE_NIVEL[desdeLanding]}</strong>. Registra tu tarjeta para activarlo; puedes cambiarlo
              abajo antes de pagar.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={nivel} onChange={(e) => {
              setNivel(e.target.value)
              if (e.target.value !== 'l') setPeriodo('mensual')
            }}>
              {niveles.map((n) => (
                <option key={n.nivel} value={n.nivel}>{n.nombre}</option>
              ))}
            </Select>
            <Select value={periodo} onChange={(e) => setPeriodo(e.target.value as 'mensual' | 'anual')}>
              <option value="mensual">Mensual</option>
              {elegido?.precio_anual ? <option value="anual">Anual</option> : null}
            </Select>
          </div>
          <Button onClick={() => void contratar()} disabled={ocupado || !monto}>
            {ocupado ? 'Redirigiendo a Flow…' : `Registrar tarjeta${monto ? ` · ${formatCLP(monto)}` : ''}`}
          </Button>
          <p className="text-xs text-fg-muted">
            Pagas en Flow con tarjeta de crédito o débito. Los datos de la tarjeta no pasan por Mi Socio Pyme.
          </p>
        </div>
      )}

      {cobros.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {cobros.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="text-fg-body">
                {formatFecha(c.periodo_desde)} · {formatCLP(c.monto)}
              </span>
              <Badge tone={COBRO[c.estado].tono}>{COBRO[c.estado].texto}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
