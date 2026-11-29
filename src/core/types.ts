/**
 * Tipos de dominio de Mi Socio Pyme (espejo del esquema en supabase/migrations).
 * El cliente de Supabase se usa sin genéricos para simplificar; estas
 * interfaces tipan los resultados en la capa de datos.
 */

/** Plan de suscripción (migración 0025). */
export type Plan = 'prueba' | 'mensual' | 'anual' | 'dueno'

/** Nivel del plan (migración 0027): Socio · Socio Pro · Socio Pro Max · A medida. */
export type Nivel = 's' | 'm' | 'l' | 'medida'

/** Fila del catálogo niveles_plan (s, m, l). null en los topes = sin límite. */
export interface NivelPlanConfig {
  nivel: Exclude<Nivel, 'medida'>
  nombre: string
  precio_mensual: number
  /** null = no se vende con membresía anual */
  precio_anual: number | null
  modulos: string[]
  plan_ia: PlanIa | null
  max_productos: number | null
  max_ubicaciones: number | null
  max_usuarios: number | null
  reportes_completos: boolean
  permisos_a_medida: boolean
  orden: number
}

/** Uso de un recurso frente al tope del plan (tope null = sin límite). */
export interface UsoRecurso {
  usados: number
  tope: number | null
}

/** Respuesta de uso_plan(): nivel vigente, siguiente nivel y medidores. */
export interface UsoPlan {
  /** null = empresa sin nivel asignado (sin topes) */
  nivel: Nivel | null
  nombre: string | null
  reportes_completos: boolean
  permisos_a_medida: boolean
  siguiente: { nivel: Nivel; nombre: string } | null
  productos: UsoRecurso
  ubicaciones: UsoRecurso
  usuarios: UsoRecurso
}

/** Suscripción con cobro automático por Flow (migración 0030). */
export type EstadoSuscripcion = 'pendiente_tarjeta' | 'activa' | 'morosa' | 'cancelada'

export interface SuscripcionFlow {
  empresa_id: string
  nivel: Exclude<Nivel, 'medida'>
  periodo: 'mensual' | 'anual'
  estado: EstadoSuscripcion
  tarjeta_marca: string | null
  tarjeta_ultimos4: string | null
  proximo_cobro: string | null
  cancela_al_vencer: boolean
  /** Cambio de plan con la suscripción vigente (0033): una bajada espera al próximo cobro. */
  nivel_siguiente: Exclude<Nivel, 'medida'> | null
  periodo_siguiente: 'mensual' | 'anual' | null
  cambio_desde: string | null
}

/** Motivo de cancelación (0034, mismo check que bajas_flow.motivo). */
export type MotivoBaja =
  | 'precio'
  | 'no_uso'
  | 'faltan_funciones'
  | 'dificil'
  | 'otro_sistema'
  | 'cierre'
  | 'temporal'
  | 'otro'

export interface CobroFlow {
  id: string
  nivel: Exclude<Nivel, 'medida'>
  periodo: 'mensual' | 'anual'
  monto: number
  periodo_desde: string
  periodo_hasta: string
  estado: 'pendiente' | 'pagado' | 'fallido' | 'anulado'
  intentos: number
  pagado_en: string | null
}

/** Plan del asistente con IA (lo define el administrador general; null = sin asistente). */
export type PlanIa = 'basico' | 'pro' | 'max'

export interface PlanIaConfig {
  plan: PlanIa
  nombre: string
  mensajes_dia_empresa: number
  /** null = sin límite por persona: solo cuenta la bolsa diaria de la empresa */
  mensajes_dia_usuario: number | null
  orden: number
}

/** Estado del asistente para quien consulta (mi_uso_ia / respuesta de la Edge Function). */
export interface UsoIa {
  permitido: boolean
  motivo: string | null
  plan?: PlanIa | null
  plan_nombre?: string | null
  /** Nivel del plan de la empresa; sin nivel, plan_nombre es el nombre interno del asistente */
  nivel?: Nivel | null
  usados_usuario?: number
  /** null = el plan no tiene límite por persona */
  tope_usuario?: number | null
  usados_empresa?: number
  tope_empresa?: number
}
export type RolEmpresa = 'admin' | 'integrante'
export type Puesto = 'admin' | 'bodega' | 'tienda' | 'auditor'
export type TipoUbicacion = 'bodega' | 'tienda'
export type TipoMovimiento = 'entrada' | 'salida' | 'transferencia' | 'ajuste'
export type EstadoSync = 'local' | 'sincronizado' | 'rechazado'
export type EstadoTransferencia =
  | 'borrador'
  | 'pendiente_despacho'
  | 'en_transito'
  | 'recibida'
  | 'recibida_con_diferencias'
  | 'cancelada'
export type MedioPago = 'efectivo' | 'transferencia' | 'debito'
export type TipoNegocio = 'retail' | 'restaurante' | 'mixto'
export type EstadoStock = 'ok' | 'bajo' | 'sin' | 'exceso'

export interface Empresa {
  id: string
  nombre: string
  moneda: string
  plan: Plan
  prueba_hasta: string | null
  /** Fecha de alta del plan mensual/anual (ancla de los ciclos) o del pago único */
  plan_inicio?: string | null
  /** Fin del período pagado (mensual/anual) */
  plan_vence?: string | null
  /** Días de uso después del vencimiento antes de bloquear */
  dias_gracia?: number
  /** Desde cuántos días antes del vencimiento se avisa al admin de la empresa */
  aviso_dias_antes?: number
  /** Cada cuántas horas se repite el aviso emergente (24 = una vez al día) */
  aviso_cada_horas?: number
  modulos: string[]
  reposicion?: ParametrosReposicion
  /** retail | restaurante: valor por defecto de controla_stock en productos nuevos */
  tipo_negocio?: TipoNegocio
  /** Tallas y colores (variantes) habilitados */
  usa_variantes?: boolean
  /** Plan del asistente con IA; null = sin asistente */
  plan_ia?: PlanIa | null
  /** Nivel del plan; null = sin nivel (sin topes) */
  nivel?: Nivel | null
  /** Topes propios del nivel «medida» (null = sin límite) */
  max_productos?: number | null
  max_ubicaciones?: number | null
  max_usuarios?: number | null
  /** Precio mensual cotizado de «A medida» (CLP); null en los niveles estándar */
  precio_medida?: number | null
  created_at: string
}

/** Parámetros de la proyección de reposición (empresas.reposicion). */
export interface ParametrosReposicion {
  semanas: number
  seguridad_pct: number
  ajuste_pct: number
}

export interface Profile {
  id: string
  email: string
  nombre: string
  empresa_id: string | null
  role: RolEmpresa
  puesto: Puesto
  es_owner: boolean
  activo: boolean
  must_change_password: boolean
  permissions: Record<string, boolean>
  created_at: string
}

export interface Ubicacion {
  id: string
  empresa_id: string
  nombre: string
  tipo: TipoUbicacion
  parent_id: string | null
  direccion: string | null
  activa: boolean
  created_at: string
}

export interface Categoria {
  id: string
  empresa_id: string
  nombre: string
  parent_id: string | null
  created_at: string
}

export interface Producto {
  id: string
  empresa_id: string
  sku: string
  codigo_barras: string | null
  nombre: string
  descripcion: string | null
  categoria_id: string | null
  marca: string | null
  unidad_medida: string
  foto_url: string | null
  precio_venta: number
  costo_referencia: number
  stock_minimo: number
  stock_objetivo: number
  /** false: se vende sin llevar existencias (platos, servicios) */
  controla_stock: boolean
  /** Restaurante: false = no pasa por cocina (bebidas, envasados); va directo a la cuenta */
  va_a_cocina?: boolean
  activo: boolean
  created_at: string
}

export interface ProductoVariante {
  id: string
  producto_id: string
  empresa_id: string
  sku: string
  talla: string | null
  color: string | null
  modelo: string | null
  activa: boolean
}

export interface Proveedor {
  id: string
  empresa_id: string
  nombre: string
  contacto: string | null
  telefono: string | null
  email: string | null
  activo: boolean
}

export interface MotivoSalida {
  id: string
  empresa_id: string
  nombre: string
  activo: boolean
  created_at: string
}

/** Otra forma de vender o comprar un producto: «Caja x50» = 50 unidades, con precio y código propios */
export interface ProductoPresentacion {
  id: string
  empresa_id: string
  producto_id: string
  nombre: string
  /** Unidades base que trae (2 o más) */
  factor: number
  precio_venta: number
  codigo_barras: string | null
  se_vende: boolean
  activa: boolean
}

export interface UnidadMedida {
  id: string
  empresa_id: string
  codigo: string
  nombre: string
}

export interface Stock {
  id: string
  empresa_id: string
  producto_id: string
  variante_id: string | null
  ubicacion_id: string
  disponible: number
  reservado: number
  transito: number
  updated_at: string
}

export interface Movimiento {
  id: string
  empresa_id: string
  uuid_local: string
  tipo: TipoMovimiento
  producto_id: string
  variante_id: string | null
  ubicacion_origen_id: string | null
  ubicacion_destino_id: string | null
  cantidad: number
  motivo_id: string | null
  referencia: string | null
  observaciones: string | null
  usuario_id: string
  estado_sync: EstadoSync
  created_at: string
}

export interface Recepcion {
  id: string
  empresa_id: string
  proveedor_id: string | null
  origen_texto: string | null
  ubicacion_destino_id: string
  observaciones: string | null
  usuario_id: string
  created_at: string
}

export interface RecepcionItem {
  id: string
  recepcion_id: string
  producto_id: string
  variante_id: string | null
  cantidad: number
  costo_unitario: number | null
}

export interface Transferencia {
  id: string
  empresa_id: string
  folio: string
  origen_id: string
  destino_id: string
  estado: EstadoTransferencia
  observaciones: string | null
  usuario_despacho_id: string | null
  usuario_recepcion_id: string | null
  despachada_at: string | null
  recibida_at: string | null
  created_at: string
}

export interface TransferenciaItem {
  id: string
  transferencia_id: string
  producto_id: string
  variante_id: string | null
  cantidad_enviada: number
  cantidad_recibida: number | null
  diferencia: number | null
}

export interface Venta {
  id: string
  empresa_id: string
  folio: string
  ubicacion_id: string
  usuario_id: string
  descuento_tipo: 'porcentaje' | 'monto'
  descuento_valor: number
  neto: number
  iva: number
  total: number
  medio_pago: MedioPago
  referencia_pago: string | null
  estado_sync: EstadoSync
  estado: EstadoVenta
  monto_devuelto: number
  /** Restaurante: propina (fuera del total), cuenta y garzón */
  propina?: number
  cuenta_id?: string | null
  garzon_id?: string | null
  created_at: string
}

export type EstadoVenta = 'vigente' | 'devuelta_parcial' | 'anulada'

export interface Devolucion {
  id: string
  venta_id: string
  ubicacion_id: string
  folio: string
  tipo: 'anulacion' | 'devolucion'
  motivo: string
  total: number
  usuario_id: string
  created_at: string
}

export interface VentaItem {
  id: string
  venta_id: string
  producto_id: string
  variante_id: string | null
  descripcion: string
  cantidad: number
  precio_unitario: number
  total_linea: number
  cantidad_devuelta: number
  /** Presentación vendida (caja, pack); null = unidad suelta */
  presentacion_id?: string | null
  /** Unidades base por cada unidad vendida (1 = unidad suelta) */
  factor?: number
}

export interface Voucher {
  id: string
  empresa_id: string
  numero: string
  tipo: 'movimiento' | 'venta' | 'transferencia' | 'devolucion'
  referencia_id: string
  ubicacion_id: string | null
  usuario_id: string | null
  detalle: Record<string, unknown>
  estado_sync: EstadoSync
  created_at: string
}

export interface UbicacionAcceso {
  id: string
  user_id: string
  ubicacion_id: string
  empresa_id: string
}

export interface AdminAuditoria {
  id: string
  actor_id: string | null
  accion: string
  objetivo_id: string | null
  detalle: Record<string, unknown> | null
  empresa_id: string | null
  created_at: string
}

export interface VarianteConStock extends ProductoVariante {
  disponible: number
  reservado: number
  transito: number
}

export interface ProductoConStock extends Producto {
  categoria_nombre?: string | null
  /** Total del producto (todas las variantes y el stock antiguo sin talla) */
  disponible: number
  reservado: number
  transito: number
  estado_stock: EstadoStock
  /** Tallas/colores activos con su stock; vacío si el producto no tiene variantes */
  variantes: VarianteConStock[]
  /** Stock antiguo sin talla de un producto que ya tiene variantes */
  legado: number
  /** Cajas/packs activos del producto (solo productos sin variantes) */
  presentaciones: ProductoPresentacion[]
}

export type EstadoReposicion = 'quebrado' | 'por_quebrar' | 'bajo_minimo' | 'ok'

/** Fila de proyeccion_reposicion(): un producto en una ubicación. Fechas como 'AAAA-MM-DD'. */
export interface FilaReposicion {
  producto_id: string
  variante_id: string | null
  /** «M · Negro» o null */
  variante: string | null
  ubicacion_id: string
  ubicacion_nombre: string
  ubicacion_tipo: TipoUbicacion
  nombre: string
  sku: string
  foto_url: string | null
  categoria: string | null
  stock_minimo: number
  disponible: number
  transito: number
  vendido_hoy: number
  prom_diario: number
  /** Venta promedio esperada de lunes (0) a domingo (6) */
  prom_por_dia: number[]
  demanda_periodo: number
  seguridad: number
  objetivo: number
  sugerido: number
  desde_bodega: number
  comprar: number
  bodega_origen_id: string | null
  bodega_disponible: number
  fecha_quiebre: string | null
  dias_cobertura: number | null
  estado: EstadoReposicion
  con_historia: boolean
  detalle: { fecha: string; demanda: number }[]
  hoy: string
  hasta: string
  semanas_usadas: number
  factor_temporada: number
}

/** Resultado de reporte_ventas(). Fechas 'AAAA-MM-DD'; montos en CLP. */
export interface ReporteVentas {
  desde: string
  hasta: string
  dias: number
  anterior: { desde: string; hasta: string }
  totales: {
    monto: number
    neto: number
    iva: number
    tickets: number
    unidades: number
    monto_ant: number
    tickets_ant: number
    unidades_ant: number
  }
  tiendas: {
    id: string
    nombre: string
    monto: number
    tickets: number
    unidades: number
    monto_ant: number
    tickets_ant: number
    unidades_ant: number
  }[]
  por_dia: { fecha: string; tienda: string; monto: number }[]
  /** dow: 1 = lunes … 7 = domingo */
  por_dia_semana: { tienda: string; dow: number; monto_prom: number }[]
  top_productos: { id: string; nombre: string; sku: string; foto_url: string | null; unidades: number; monto: number }[]
  medios: { medio: MedioPago; monto: number; tickets: number }[]
  categorias: { categoria: string; monto: number; unidades: number }[]
}

// ---------------- Restaurante ----------------
export interface Mesa {
  id: string
  empresa_id: string
  ubicacion_id: string
  nombre: string
  zona: string | null
  capacidad: number
  orden: number
  activa: boolean
}

export type EstadoComanda = 'pendiente' | 'preparando' | 'lista' | 'entregada' | 'anulada'

export interface Cuenta {
  id: string
  ubicacion_id: string
  mesa_id: string
  estado: 'abierta' | 'cobrada' | 'anulada'
  comensales: number | null
  garzon_id: string
  venta_id: string | null
  abierta_at: string
}

export interface Comanda {
  id: string
  ubicacion_id: string
  cuenta_id: string
  numero: number
  estado: EstadoComanda
  usuario_id: string
  created_at: string
  actualizada_at: string
}

export interface CuentaItem {
  id: string
  cuenta_id: string
  /** null: el producto no pasa por cocina y se agregó directo a la cuenta */
  comanda_id: string | null
  producto_id: string
  variante_id: string | null
  descripcion: string
  cantidad: number
  precio_unitario: number
  nota: string | null
  anulado: boolean
  created_at: string
}
