import { supabase } from '@/core/supabase/client'
import { conRespaldo } from '@/core/offline/respaldo'
import { compararVariantes } from '@/lib/variantes'
import type {
  Categoria,
  Comanda,
  Cuenta,
  CuentaItem,
  Mesa,
  Empresa,
  EstadoStock,
  FilaReposicion,
  ReporteVentas,
  Movimiento,
  MotivoSalida,
  Producto,
  ProductoConStock,
  ProductoVariante,
  ProductoPresentacion,
  VarianteConStock,
  NivelPlanConfig,
  SuscripcionFlow,
  CobroFlow,
  MotivoBaja,
  PlanIaConfig,
  UsoPlan,
  Profile,
  Proveedor,
  Stock,
  Transferencia,
  UsoIa,
  Venta,
  Voucher,
  UnidadMedida
} from '@/core/types'

function estadoStock(disponible: number, minimo: number, controla = true): EstadoStock {
  if (!controla) return 'ok'
  if (disponible <= 0) return 'sin'
  if (disponible <= minimo) return 'bajo'
  return 'ok'
}

export async function listarEmpresas(): Promise<Empresa[]> {
  const { data } = await supabase.from('empresas').select('*').order('nombre')
  return (data as Empresa[]) ?? []
}

export async function listarUbicaciones() {
  const { data } = await supabase
    .from('ubicaciones')
    .select('*')
    .order('tipo')
    .order('nombre')
  return data ?? []
}

export async function listarCategorias(): Promise<Categoria[]> {
  return conRespaldo('categorias', async () => {
    const { data, error } = await supabase.from('categorias').select('*').order('nombre')
    if (error) throw error
    return (data as Categoria[]) ?? []
  })
}

export async function listarUnidades(): Promise<UnidadMedida[]> {
  return conRespaldo('unidades_medida', async () => {
    const { data, error } = await supabase.from('unidades_medida').select('*').order('codigo')
    if (error) throw error
    return (data as UnidadMedida[]) ?? []
  })
}

export async function listarProveedores(): Promise<Proveedor[]> {
  const { data } = await supabase.from('proveedores').select('*').order('nombre')
  return (data as Proveedor[]) ?? []
}

export async function listarMotivos(): Promise<MotivoSalida[]> {
  return conRespaldo('motivos', async () => {
    const { data, error } = await supabase
      .from('motivos_salida')
      .select('*')
      .eq('activo', true)
      .order('nombre')
    if (error) throw error
    return (data as MotivoSalida[]) ?? []
  })
}

/**
 * Productos con existencias y estado calculado para una ubicación concreta.
 * Queda una copia local por usuario y ubicación para vender sin conexión.
 */
export async function listarProductosConStock(
  ubicacionId: string | null
): Promise<ProductoConStock[]> {
  return conRespaldo(`productos:${ubicacionId ?? 'todas'}`, () => cargarProductosConStock(ubicacionId))
}

async function cargarProductosConStock(ubicacionId: string | null): Promise<ProductoConStock[]> {
  let stockQuery = supabase.from('stock').select('*')
  if (ubicacionId) stockQuery = stockQuery.eq('ubicacion_id', ubicacionId)
  // Las cuatro consultas son independientes: en paralelo, un solo viaje de espera
  const [
    { data: productos, error: e1 },
    { data: categorias, error: e2 },
    { data: stock, error: e3 },
    { data: variantes, error: e4 },
    { data: presentaciones }
  ] = await Promise.all([
    supabase.from('productos').select('*').order('nombre'),
    supabase.from('categorias').select('id, nombre'),
    stockQuery,
    supabase.from('producto_variantes').select('*').eq('activa', true).order('sku'),
    // Si falla (p. ej. tabla aún no disponible), el catálogo sigue funcionando sin cajas
    supabase.from('producto_presentaciones').select('*').eq('activa', true).order('factor')
  ])
  const error = e1 ?? e2 ?? e3 ?? e4
  if (error) throw error

  // Stock por variante y stock antiguo sin talla
  const porVariante = new globalThis.Map<string, { disponible: number; reservado: number; transito: number }>()
  const sinVariante = new globalThis.Map<string, number>()
  for (const s of (stock ?? []) as Stock[]) {
    if (s.variante_id) {
      const a = porVariante.get(s.variante_id) ?? { disponible: 0, reservado: 0, transito: 0 }
      a.disponible += s.disponible
      a.reservado += s.reservado
      a.transito += s.transito
      porVariante.set(s.variante_id, a)
    } else {
      sinVariante.set(s.producto_id, (sinVariante.get(s.producto_id) ?? 0) + s.disponible)
    }
  }
  const variantesDe = new globalThis.Map<string, VarianteConStock[]>()
  for (const v of (variantes ?? []) as ProductoVariante[]) {
    const st = porVariante.get(v.id) ?? { disponible: 0, reservado: 0, transito: 0 }
    variantesDe.set(v.producto_id, [...(variantesDe.get(v.producto_id) ?? []), { ...v, ...st }])
  }
  for (const lista of variantesDe.values()) lista.sort(compararVariantes)
  const presentacionesDe = new globalThis.Map<string, ProductoPresentacion[]>()
  for (const x of (presentaciones ?? []) as ProductoPresentacion[]) {
    presentacionesDe.set(x.producto_id, [...(presentacionesDe.get(x.producto_id) ?? []), x])
  }

  const catMap = new globalThis.Map((categorias ?? []).map((c) => [c.id, c.nombre]))
  const stockMap = new globalThis.Map<string, Stock>()
  for (const s of (stock ?? []) as Stock[]) {
    const actual = stockMap.get(s.producto_id)
    if (!actual) stockMap.set(s.producto_id, { ...s })
    else {
      actual.disponible += s.disponible
      actual.reservado += s.reservado
      actual.transito += s.transito
    }
  }

  return ((productos ?? []) as Producto[]).map((p) => {
    const s = stockMap.get(p.id)
    const disponible = s?.disponible ?? 0
    return {
      ...p,
      categoria_nombre: p.categoria_id ? catMap.get(p.categoria_id) ?? null : null,
      disponible,
      reservado: s?.reservado ?? 0,
      transito: s?.transito ?? 0,
      estado_stock: estadoStock(disponible, p.stock_minimo, p.controla_stock !== false),
      variantes: variantesDe.get(p.id) ?? [],
      legado: variantesDe.has(p.id) ? sinVariante.get(p.id) ?? 0 : 0,
      presentaciones: presentacionesDe.get(p.id) ?? []
    }
  })
}

export interface ResumenDashboard {
  productosActivos: number
  unidadesDisponibles: number
  bajoMinimo: number
  sinStock: number
  transferenciasPendientes: number
  movimientosPendientes: number
  /** Ventas sincronizadas sin stock suficiente en los últimos 7 días */
  ventasConDiferencia: number
  criticos: ProductoConStock[]
  porUbicacion: { ubicacion: string; unidades: number }[]
}

export async function resumenDashboard(ubicacionId: string | null): Promise<ResumenDashboard> {
  // Todas las consultas son independientes: en paralelo
  const [
    productos,
    { data: transf },
    { data: pendSync },
    { count: conDiferencia },
    { data: ubicaciones },
    { data: stockAll }
  ] = await Promise.all([
    listarProductosConStock(ubicacionId),
    supabase.from('transferencias').select('estado').in('estado', ['pendiente_despacho', 'en_transito']),
    supabase.from('movimientos').select('id').eq('estado_sync', 'local'),
    supabase
      .from('ventas')
      .select('id', { count: 'exact', head: true })
      .eq('con_diferencia', true)
      .gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()),
    supabase.from('ubicaciones').select('id, nombre'),
    supabase.from('stock').select('ubicacion_id, disponible')
  ])
  const activos = productos.filter((p) => p.activo)
  const ubiMap = new globalThis.Map((ubicaciones ?? []).map((u) => [u.id, u.nombre]))
  const acc = new globalThis.Map<string, number>()
  for (const s of stockAll ?? []) {
    const nombre = ubiMap.get(s.ubicacion_id as string) ?? '—'
    acc.set(nombre, (acc.get(nombre) ?? 0) + (s.disponible as number))
  }

  return {
    productosActivos: activos.length,
    unidadesDisponibles: activos.reduce((a, p) => a + p.disponible, 0),
    bajoMinimo: activos.filter((p) => p.estado_stock === 'bajo').length,
    sinStock: activos.filter((p) => p.estado_stock === 'sin').length,
    transferenciasPendientes: (transf ?? []).length,
    movimientosPendientes: (pendSync ?? []).length,
    ventasConDiferencia: conDiferencia ?? 0,
    criticos: activos
      .filter((p) => p.estado_stock !== 'ok')
      .sort((a, b) => a.disponible - b.disponible)
      .slice(0, 8),
    porUbicacion: [...acc.entries()].map(([ubicacion, unidades]) => ({ ubicacion, unidades }))
  }
}

/** Una página del historial de movimientos (filtrado en el servidor) y el total que coincide. */
export async function listarMovimientos(filtros: {
  tipo?: string
  estado?: string
  referencia?: string
  /** Rango de fechas (ISO): desde incluido, hasta excluido. Sin ellos, todo el historial. */
  fechaDesde?: string
  fechaHasta?: string
  desde?: number
  cantidad?: number
}): Promise<{ filas: Movimiento[]; total: number }> {
  const desde = filtros.desde ?? 0
  let q = supabase
    .from('movimientos')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(desde, desde + (filtros.cantidad ?? 100) - 1)
  if (filtros.tipo) q = q.eq('tipo', filtros.tipo)
  if (filtros.estado) q = q.eq('estado_sync', filtros.estado)
  if (filtros.fechaDesde) q = q.gte('created_at', filtros.fechaDesde)
  if (filtros.fechaHasta) q = q.lt('created_at', filtros.fechaHasta)
  if (filtros.referencia) q = q.ilike('referencia', `%${filtros.referencia.replace(/[%_]/g, '')}%`)
  const { data, count, error } = await q
  if (error) throw error
  return { filas: (data as Movimiento[]) ?? [], total: count ?? 0 }
}

export async function listarVentas(): Promise<Venta[]> {
  const { data } = await supabase
    .from('ventas')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)
  return (data as Venta[]) ?? []
}

export async function listarVouchers(): Promise<Voucher[]> {
  const { data } = await supabase
    .from('vouchers')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)
  return (data as Voucher[]) ?? []
}

export async function listarTransferencias(): Promise<Transferencia[]> {
  const { data } = await supabase
    .from('transferencias')
    .select('*')
    .order('created_at', { ascending: false })
  return (data as Transferencia[]) ?? []
}

export async function listarUsuarios(): Promise<Profile[]> {
  const { data } = await supabase.from('profiles').select('*').order('nombre')
  return (data as Profile[]) ?? []
}

export async function listarAccesos() {
  const { data } = await supabase.from('ubicacion_acceso').select('*')
  return data ?? []
}

/** Ubicaciones autorizadas por usuario (sin entrada = todas). */
export async function accesosPorUsuario(empresaId?: string): Promise<Record<string, string[]>> {
  let q = supabase.from('ubicacion_acceso').select('user_id, ubicacion_id')
  if (empresaId) q = q.eq('empresa_id', empresaId)
  const { data } = await q
  const m: Record<string, string[]> = {}
  for (const a of (data ?? []) as { user_id: string; ubicacion_id: string }[]) {
    ;(m[a.user_id] ??= []).push(a.ubicacion_id)
  }
  return m
}

/** null = todas las ubicaciones. Devuelve el mensaje de error, si lo hay. */
export async function actualizarUbicacionesUsuario(userId: string, ubicaciones: string[] | null): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('admin-users', {
    body: { accion: 'actualizar_ubicaciones', user_id: userId, ubicaciones: ubicaciones ?? [] }
  })
  return (data as { error?: string } | null)?.error ?? error?.message ?? null
}

export async function evolucionMovimientos(ubicacionId: string | null) {
  let q = supabase
    .from('movimientos')
    .select('tipo, created_at')
    .gte('created_at', new Date(Date.now() - 13 * 86400000).toISOString())
  if (ubicacionId) {
    q = q.or(`ubicacion_origen_id.eq.${ubicacionId},ubicacion_destino_id.eq.${ubicacionId}`)
  }
  const { data } = await q
  const dias: { fecha: string; entradas: number; salidas: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000)
    const key = d.toISOString().slice(0, 10)
    dias.push({ fecha: key, entradas: 0, salidas: 0 })
  }
  for (const m of data ?? []) {
    const key = (m.created_at as string).slice(0, 10)
    const fila = dias.find((x) => x.fecha === key)
    if (!fila) continue
    if (m.tipo === 'entrada') fila.entradas += 1
    if (m.tipo === 'salida') fila.salidas += 1
  }
  return dias
}

/** Proyección de reposición hasta `hasta` ('AAAA-MM-DD'); sin fecha, hasta el próximo domingo. */
export async function proyeccionReposicion(hasta?: string | null): Promise<FilaReposicion[]> {
  const { data, error } = await supabase.rpc('proyeccion_reposicion', hasta ? { p_hasta: hasta } : {})
  if (error) throw error
  return (data as FilaReposicion[]) ?? []
}

export async function simularHistoria(semanas = 12): Promise<number> {
  const { data, error } = await supabase.rpc('simular_historia', { p_semanas: semanas })
  if (error) throw error
  return data as number
}

export async function borrarHistoriaSimulada(): Promise<number> {
  const { data, error } = await supabase.rpc('borrar_historia_simulada')
  if (error) throw error
  return data as number
}

/** Una transferencia por (bodega → tienda) con todos sus productos. */
export async function crearTransferenciasSugeridas(
  filas: Pick<FilaReposicion, 'producto_id' | 'variante_id' | 'ubicacion_id' | 'bodega_origen_id' | 'desde_bodega'>[],
  observacion: string
): Promise<number> {
  const grupos = new Map<string, typeof filas>()
  for (const f of filas) {
    if (!f.bodega_origen_id || f.desde_bodega <= 0) continue
    const k = `${f.bodega_origen_id}|${f.ubicacion_id}`
    grupos.set(k, [...(grupos.get(k) ?? []), f])
  }
  let creadas = 0
  for (const [k, items] of grupos) {
    const [origen, destino] = k.split('|')
    const { error } = await supabase.rpc('crear_transferencia', {
      p_origen: origen,
      p_destino: destino,
      p_items: items.map((i) => ({
        producto_id: i.producto_id,
        variante_id: i.variante_id,
        cantidad_enviada: i.desde_bodega
      })),
      p_observaciones: observacion
    })
    if (error) throw error
    creadas++
  }
  return creadas
}

export async function reporteVentas(desde: string, hasta: string, tienda?: string | null): Promise<ReporteVentas> {
  const { data, error } = await supabase.rpc('reporte_ventas', {
    p_desde: desde,
    p_hasta: hasta,
    ...(tienda ? { p_tienda: tienda } : {})
  })
  if (error) throw error
  return data as ReporteVentas
}

/** Ventas simuladas (historia de demo) en el período, para avisarlo en Reportes. */
export async function contarVentasSimuladas(desde: string, hasta: string, tienda?: string | null): Promise<number> {
  // Días locales «AAAA-MM-DD»: desde el inicio de `desde` hasta el fin de `hasta`
  const fin = new Date(`${hasta}T00:00:00`)
  fin.setDate(fin.getDate() + 1)
  let q = supabase
    .from('ventas')
    .select('id', { count: 'exact', head: true })
    .eq('simulado', true)
    .gte('created_at', new Date(`${desde}T00:00:00`).toISOString())
    .lt('created_at', fin.toISOString())
  if (tienda) q = q.eq('ubicacion_id', tienda)
  const { count } = await q
  return count ?? 0
}

/** Unidades vendidas por producto en una ubicación (últimos `dias`), para ordenar el POS. */
export async function rankingVentas(ubicacionId: string, dias = 30): Promise<Map<string, number>> {
  const filas = await conRespaldo(`ranking:${ubicacionId}`, async () => {
    const { data, error } = await supabase.rpc('ranking_ventas', { p_ubicacion: ubicacionId, p_dias: dias })
    if (error) throw error
    return (data as { producto_id: string; unidades: number }[]) ?? []
  })
  return new globalThis.Map(filas.map((f) => [f.producto_id, Number(f.unidades)]))
}

// ---------------- Restaurante ----------------
export interface Salon {
  mesas: Mesa[]
  cuentas: Cuenta[]
  comandas: Comanda[]
  items: CuentaItem[]
}

/** Mesas de la tienda con sus cuentas abiertas, comandas e ítems. */
export async function cargarSalon(ubicacionId: string): Promise<Salon> {
  const [m, c] = await Promise.all([
    supabase.from('mesas').select('*').eq('ubicacion_id', ubicacionId).eq('activa', true).order('orden').order('nombre'),
    supabase.from('cuentas').select('*').eq('ubicacion_id', ubicacionId).eq('estado', 'abierta')
  ])
  if (m.error) throw m.error
  if (c.error) throw c.error
  const cuentas = (c.data as Cuenta[]) ?? []
  const ids = cuentas.map((x) => x.id)
  if (!ids.length) return { mesas: (m.data as Mesa[]) ?? [], cuentas, comandas: [], items: [] }
  const [co, it] = await Promise.all([
    supabase.from('comandas').select('*').in('cuenta_id', ids).order('numero'),
    supabase.from('cuenta_items').select('*').in('cuenta_id', ids).order('created_at')
  ])
  if (co.error) throw co.error
  if (it.error) throw it.error
  return { mesas: (m.data as Mesa[]) ?? [], cuentas, comandas: (co.data as Comanda[]) ?? [], items: (it.data as CuentaItem[]) ?? [] }
}

export interface ComandaCocina extends Comanda {
  mesa: string
  items: CuentaItem[]
}

/** Comandas abiertas de la tienda (pendientes, en preparación y listas). */
export async function comandasCocina(ubicacionId: string): Promise<ComandaCocina[]> {
  const { data, error } = await supabase
    .from('comandas')
    .select('*, cuentas(mesas(nombre)), cuenta_items(*)')
    .eq('ubicacion_id', ubicacionId)
    .in('estado', ['pendiente', 'preparando', 'lista'])
    .order('created_at')
  if (error) throw error
  type Fila = Comanda & { cuentas: { mesas: { nombre: string } | null } | null; cuenta_items: CuentaItem[] }
  return ((data as Fila[]) ?? []).map(({ cuentas, cuenta_items, ...c }) => ({
    ...c,
    mesa: cuentas?.mesas?.nombre ?? '—',
    items: cuenta_items.filter((i) => !i.anulado)
  }))
}

export interface FilaPropina {
  garzon_id: string | null
  garzon: string
  cuentas: number
  ventas: number
  propinas: number
}

export async function reportePropinas(desde: string, hasta: string, tienda?: string | null): Promise<FilaPropina[]> {
  const { data, error } = await supabase.rpc('reporte_propinas', {
    p_desde: desde,
    p_hasta: hasta,
    ...(tienda ? { p_tienda: tienda } : {})
  })
  if (error) throw error
  return (data as FilaPropina[]) ?? []
}

// ---------------- Asistente con IA ----------------

export interface TurnoAsistente {
  rol: 'usuario' | 'asistente'
  texto: string
}

/** Plan, topes y uso de hoy de quien consulta. */
export async function miUsoIa(): Promise<UsoIa | null> {
  const { data, error } = await supabase.rpc('mi_uso_ia')
  if (error) return null
  return data as UsoIa
}

/** Pregunta al asistente. Lanza Error con el mensaje para mostrar; trae el uso actualizado si lo hay. */
export async function preguntarAsistente(
  mensaje: string,
  historial: TurnoAsistente[],
  ubicacionId: string | null
): Promise<{ respuesta: string; uso: UsoIa | null }> {
  const { data, error } = await supabase.functions.invoke('asistente', {
    body: { mensaje, historial, ubicacion_id: ubicacionId }
  })
  if (error) {
    // Respuesta con error (403/429/502…): el cuerpo trae el motivo y el uso
    let cuerpo: { error?: string; uso?: UsoIa } | null = null
    const ctx = (error as { context?: Response }).context
    try {
      cuerpo = ctx ? await ctx.json() : null
    } catch {
      cuerpo = null
    }
    throw Object.assign(new Error(cuerpo?.error ?? 'No se pudo conectar con el asistente. Revisa tu conexión.'), {
      uso: cuerpo?.uso ?? null
    })
  }
  const r = data as { respuesta?: string; uso?: UsoIa; error?: string }
  if (r?.error) throw Object.assign(new Error(r.error), { uso: r.uso ?? null })
  return { respuesta: r?.respuesta ?? '', uso: r?.uso ?? null }
}

export async function listarNiveles(): Promise<NivelPlanConfig[]> {
  const { data } = await supabase.from('niveles_plan').select('*').order('orden')
  return (data as NivelPlanConfig[]) ?? []
}

/** Nivel, siguiente nivel y medidores de la empresa de quien consulta (null si no aplica). */
export async function usoPlan(): Promise<UsoPlan | null> {
  const { data, error } = await supabase.rpc('uso_plan')
  if (error) return null
  return (data as UsoPlan | null) ?? null
}

/** Suscripción de la empresa (RLS: solo su administrador o el administrador general). */
export async function miSuscripcion(empresaId: string): Promise<SuscripcionFlow | null> {
  const { data } = await supabase
    .from('suscripciones_flow')
    .select(
      'empresa_id, nivel, periodo, estado, tarjeta_marca, tarjeta_ultimos4, proximo_cobro, cancela_al_vencer, ' +
        'nivel_siguiente, periodo_siguiente, cambio_desde'
    )
    .eq('empresa_id', empresaId)
    .maybeSingle()
  return (data as SuscripcionFlow | null) ?? null
}

export async function listarCobros(empresaId: string): Promise<CobroFlow[]> {
  const { data } = await supabase
    .from('cobros_flow')
    .select('id, nivel, periodo, monto, periodo_desde, periodo_hasta, estado, intentos, pagado_en')
    .eq('empresa_id', empresaId)
    .order('periodo_desde', { ascending: false })
    .limit(12)
  return (data as CobroFlow[]) ?? []
}

async function llamarSuscripcion<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('suscripcion', { body })
  if (error) {
    let cuerpo: { error?: string } | null = null
    try {
      cuerpo = await (error as { context?: Response }).context?.json()
    } catch {
      cuerpo = null
    }
    throw new Error(cuerpo?.error ?? 'No se pudo conectar. Revisa tu conexión e intenta de nuevo.')
  }
  const r = data as T & { error?: string }
  if (r?.error) throw new Error(r.error)
  return r
}

/** Devuelve la dirección de Flow donde se registra la tarjeta. */
export async function contratarSuscripcion(nivel: string, periodo: string, empresaId?: string): Promise<string> {
  const r = await llamarSuscripcion<{ url: string }>({ accion: 'contratar', nivel, periodo, empresa_id: empresaId })
  return r.url
}

/** Cancela al fin del período pagado. El motivo es obligatorio (0034). */
export async function cancelarSuscripcion(motivo: MotivoBaja, detalle: string, empresaId?: string): Promise<void> {
  await llamarSuscripcion<{ ok: boolean }>({ accion: 'cancelar', motivo, detalle, empresa_id: empresaId })
}

/** Se queda con el descuento de retención en vez de cancelar (una vez por empresa). */
export async function aceptarOfertaRetencion(motivo: MotivoBaja, detalle: string, empresaId?: string): Promise<void> {
  await llamarSuscripcion<{ ok: boolean }>({ accion: 'aceptar_oferta', motivo, detalle, empresa_id: empresaId })
}

/** Vuelve a activar una suscripción con la cancelación programada, con el mismo plan u otro. */
export async function reactivarSuscripcion(
  nivel: string,
  periodo: string,
  empresaId?: string
): Promise<{ tipo: 'mismo' | 'subida' | 'programado'; desde: string }> {
  return await llamarSuscripcion({ accion: 'reactivar', nivel, periodo, empresa_id: empresaId })
}

/** Fecha en que la empresa aceptó la oferta de retención (null si nunca). */
/** Conjuntos que se pueden descargar en CSV (exportar_datos, 0035). */
export const CONJUNTOS_EXPORTACION = [
  { id: 'productos', label: 'Productos' },
  { id: 'variantes', label: 'Variantes y precios' },
  { id: 'stock', label: 'Stock por ubicación' },
  { id: 'ventas', label: 'Ventas' },
  { id: 'ventas_detalle', label: 'Detalle de ventas' },
  { id: 'movimientos', label: 'Movimientos de inventario' },
  { id: 'devoluciones', label: 'Devoluciones' },
  { id: 'proveedores', label: 'Proveedores' },
  { id: 'ubicaciones', label: 'Locales y bodegas' },
  { id: 'categorias', label: 'Categorías' }
] as const
export type ConjuntoExportacion = (typeof CONJUNTOS_EXPORTACION)[number]['id']

const PAGINA_EXPORTACION = 5000

/**
 * Trae todas las filas de un conjunto, de a 5000. El admin de la empresa exporta la suya
 * (vigente o hasta 30 días después del bloqueo); el admin general pasa `empresaId`, sin plazo.
 */
export async function exportarDatos(
  conjunto: ConjuntoExportacion,
  empresaId?: string
): Promise<{ filas: Record<string, string | number | null>[]; error: string | null }> {
  const filas: Record<string, string | number | null>[] = []
  for (let pagina = 0; ; pagina++) {
    const { data, error } = await supabase.rpc('exportar_datos', {
      p_conjunto: conjunto,
      p_pagina: pagina,
      ...(empresaId ? { p_empresa: empresaId } : {})
    })
    if (error) return { filas: [], error: error.message }
    const lote = (data as Record<string, string | number | null>[] | null) ?? []
    filas.push(...lote)
    if (lote.length < PAGINA_EXPORTACION) return { filas, error: null }
  }
}

export async function ofertaRetencionUsada(empresaId: string): Promise<string | null> {
  const { data } = await supabase
    .from('bajas_flow')
    .select('created_at')
    .eq('empresa_id', empresaId)
    .eq('resultado', 'acepto_oferta')
    .maybeSingle()
  return (data as { created_at: string } | null)?.created_at ?? null
}

/** Cambia el plan de la suscripción vigente: una subida rige al tiro, una bajada desde el próximo cobro. */
export async function cambiarPlanSuscripcion(
  nivel: string,
  periodo: string,
  empresaId?: string
): Promise<{ tipo: 'subida' | 'programado'; desde: string }> {
  return await llamarSuscripcion({ accion: 'cambiar', nivel, periodo, empresa_id: empresaId })
}

export async function anularCambioPlan(empresaId?: string): Promise<void> {
  await llamarSuscripcion<{ ok: boolean }>({ accion: 'anular_cambio', empresa_id: empresaId })
}

export async function listarPlanesIa(): Promise<PlanIaConfig[]> {
  const { data } = await supabase.from('planes_ia').select('*').order('orden')
  return (data as PlanIaConfig[]) ?? []
}

export interface UsoIaEmpresa {
  empresa_id: string
  nombre: string
  plan_ia: string | null
  hoy: number
  mes: number
}

/** Solo administrador general: mensajes por empresa hoy y en el mes. */
export async function usoIaEmpresas(): Promise<UsoIaEmpresa[]> {
  const { data } = await supabase.rpc('uso_ia_empresas')
  return (data as UsoIaEmpresa[]) ?? []
}
