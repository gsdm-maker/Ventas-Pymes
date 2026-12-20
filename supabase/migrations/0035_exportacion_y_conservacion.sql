-- ============================================================
-- Mi Socio Pyme · 0035 · Exportar los datos y plazo de conservación
-- 1) exportar_datos: el admin de la empresa descarga sus datos (productos, stock, ventas…)
--    en CSV. Puede hacerlo con el plan vigente y hasta 30 días después del bloqueo.
--    El admin general (owner) puede exportar cualquier empresa sin plazo (migración asistida).
-- 2) Conservación: 12 meses después del bloqueo los datos del negocio se pueden borrar.
--    empresas_para_purgar lista las empresas bloqueadas (solo owner) y purgar_empresa
--    (solo service_role, la llama admin-users) borra los datos y devuelve los usuarios para
--    que la función los elimine de Auth. La fila de la empresa y sus cobros se conservan.
-- Plazos espejo de src/core/auth/plan.ts (EXPORTAR_DIAS, CONSERVAR_MESES).
-- Reversa: al final del archivo.
-- Pruebas: supabase/pruebas/exportacion.sql
-- ============================================================

-- ---------------- Fechas del ciclo de vida ----------------
-- Momento del bloqueo: espejo de estadoPlan().bloqueo. null = no se bloquea o no hay fecha.
create or replace function public._fecha_bloqueo(
  p_plan text, p_prueba_hasta timestamptz, p_vence timestamptz, p_gracia integer)
returns timestamptz language sql immutable set search_path = public as $$
  select case
    when p_plan = 'prueba' then p_prueba_hasta
    when p_plan in ('mensual', 'anual') then p_vence + make_interval(days => coalesce(p_gracia, 0))
    else null
  end;
$$;

-- Exportar: con el plan vigente o hasta 30 días después del bloqueo
create or replace function public._exportacion_permitida(
  p_plan text, p_prueba_hasta timestamptz, p_vence timestamptz, p_gracia integer)
returns boolean language sql stable set search_path = public as $$
  select public._plan_vigente(p_plan, p_prueba_hasta, p_vence, p_gracia)
      or coalesce(public._fecha_bloqueo(p_plan, p_prueba_hasta, p_vence, p_gracia) + interval '30 days' > now(), false);
$$;

revoke execute on function public._fecha_bloqueo(text, timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke execute on function public._exportacion_permitida(text, timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public._fecha_bloqueo(text, timestamptz, timestamptz, integer) to service_role;
grant execute on function public._exportacion_permitida(text, timestamptz, timestamptz, integer) to service_role;

-- ---------------- 1 · Exportar ----------------
-- Devuelve una página (5.000 filas) del conjunto pedido como arreglo JSON, con nombres legibles
-- en vez de identificadores. El cliente pide páginas hasta recibir menos de 5.000.
-- json (no jsonb) para conservar el orden de las columnas.
create or replace function public.exportar_datos(
  p_conjunto text, p_pagina integer default 0, p_empresa uuid default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_owner boolean := public.es_owner();
  v_emp uuid;
  e public.empresas;
  v json;
  v_lim constant integer := 5000;
  v_off integer := greatest(coalesce(p_pagina, 0), 0) * 5000;
  v_tz constant text := 'America/Santiago';
begin
  if v_owner then
    v_emp := coalesce(p_empresa, public.mi_empresa());
  else
    v_emp := public.mi_empresa();
    if v_emp is null or not public.es_activo() or not public.es_admin_empresa(v_emp)
       or (p_empresa is not null and p_empresa <> v_emp) then
      raise exception 'Solo el administrador de la empresa puede exportar los datos' using errcode = '42501';
    end if;
  end if;

  select * into e from public.empresas where id = v_emp;
  if not found then raise exception 'Empresa inexistente'; end if;
  if not v_owner and not public._exportacion_permitida(e.plan, e.prueba_hasta, e.plan_vence, e.dias_gracia) then
    raise exception 'Terminó el plazo para descargar los datos. Escríbenos y vemos cómo entregártelos';
  end if;
  if exists (select 1 from public.purgas_empresa pe where pe.empresa_id = v_emp) then
    raise exception 'Los datos de esta empresa ya fueron eliminados';
  end if;

  case p_conjunto
  when 'productos' then
    select coalesce(json_agg(t), '[]') into v from (
      select p.sku, p.codigo_barras, p.nombre, p.descripcion, c.nombre as categoria, p.marca,
             p.unidad_medida, p.precio_venta, p.costo_referencia, p.stock_minimo, p.stock_objetivo,
             case when p.controla_stock then 'sí' else 'no' end as controla_stock,
             case when p.activo then 'sí' else 'no' end as activo,
             to_char(p.created_at at time zone v_tz, 'DD/MM/YYYY') as creado
        from public.productos p left join public.categorias c on c.id = p.categoria_id
       where p.empresa_id = v_emp
       order by p.nombre, p.id limit v_lim offset v_off) t;

  when 'variantes' then
    select coalesce(json_agg(t), '[]') into v from (
      select p.sku as sku_producto, p.nombre as producto, pv.sku, pv.talla, pv.color, pv.modelo,
             case when pv.activa then 'sí' else 'no' end as activa
        from public.producto_variantes pv join public.productos p on p.id = pv.producto_id
       where pv.empresa_id = v_emp
       order by p.nombre, pv.sku, pv.id limit v_lim offset v_off) t;

  when 'stock' then
    select coalesce(json_agg(t), '[]') into v from (
      select u.nombre as ubicacion, coalesce(pv.sku, p.sku) as sku, p.nombre as producto,
             nullif(concat_ws(' / ', pv.talla, pv.color, pv.modelo), '') as variante,
             s.disponible, s.reservado, s.transito,
             to_char(s.updated_at at time zone v_tz, 'DD/MM/YYYY HH24:MI') as actualizado
        from public.stock s
        join public.productos p on p.id = s.producto_id
        join public.ubicaciones u on u.id = s.ubicacion_id
        left join public.producto_variantes pv on pv.id = s.variante_id
       where s.empresa_id = v_emp
       order by u.nombre, p.nombre, s.id limit v_lim offset v_off) t;

  when 'ventas' then
    select coalesce(json_agg(t), '[]') into v from (
      select ve.folio, to_char(ve.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI') as fecha,
             u.nombre as ubicacion, coalesce(nullif(pr.nombre, ''), 'Usuario eliminado') as vendedor,
             ve.medio_pago, ve.referencia_pago, ve.descuento_tipo, ve.descuento_valor,
             ve.neto, ve.iva, ve.propina, ve.total, ve.monto_devuelto, ve.estado
        from public.ventas ve
        join public.ubicaciones u on u.id = ve.ubicacion_id
        left join public.profiles pr on pr.id = ve.usuario_id
       where ve.empresa_id = v_emp and not coalesce(ve.simulado, false)
       order by ve.created_at, ve.id limit v_lim offset v_off) t;

  when 'ventas_detalle' then
    select coalesce(json_agg(t), '[]') into v from (
      select ve.folio, to_char(ve.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI') as fecha,
             coalesce(pv.sku, p.sku) as sku, vi.descripcion, vi.cantidad, vi.precio_unitario,
             vi.total_linea, vi.cantidad_devuelta
        from public.venta_items vi
        join public.ventas ve on ve.id = vi.venta_id
        join public.productos p on p.id = vi.producto_id
        left join public.producto_variantes pv on pv.id = vi.variante_id
       where ve.empresa_id = v_emp and not coalesce(ve.simulado, false)
       order by ve.created_at, ve.id, vi.id limit v_lim offset v_off) t;

  when 'movimientos' then
    select coalesce(json_agg(t), '[]') into v from (
      select to_char(m.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI') as fecha, m.tipo,
             coalesce(pv.sku, p.sku) as sku, p.nombre as producto,
             uo.nombre as origen, ud.nombre as destino, m.cantidad, ms.nombre as motivo,
             m.referencia, m.observaciones, coalesce(nullif(pr.nombre, ''), 'Usuario eliminado') as usuario
        from public.movimientos m
        join public.productos p on p.id = m.producto_id
        left join public.producto_variantes pv on pv.id = m.variante_id
        left join public.ubicaciones uo on uo.id = m.ubicacion_origen_id
        left join public.ubicaciones ud on ud.id = m.ubicacion_destino_id
        left join public.motivos_salida ms on ms.id = m.motivo_id
        left join public.profiles pr on pr.id = m.usuario_id
       where m.empresa_id = v_emp and not coalesce(m.simulado, false)
       order by m.created_at, m.id limit v_lim offset v_off) t;

  when 'devoluciones' then
    select coalesce(json_agg(t), '[]') into v from (
      select d.folio, to_char(d.created_at at time zone v_tz, 'DD/MM/YYYY HH24:MI') as fecha,
             ve.folio as folio_venta, u.nombre as ubicacion, d.tipo, d.motivo, d.total,
             coalesce(nullif(pr.nombre, ''), 'Usuario eliminado') as usuario
        from public.devoluciones d
        left join public.ventas ve on ve.id = d.venta_id
        left join public.ubicaciones u on u.id = d.ubicacion_id
        left join public.profiles pr on pr.id = d.usuario_id
       where d.empresa_id = v_emp
       order by d.created_at, d.id limit v_lim offset v_off) t;

  when 'proveedores' then
    select coalesce(json_agg(t), '[]') into v from (
      select pv.nombre, pv.contacto, pv.telefono, pv.email,
             case when pv.activo then 'sí' else 'no' end as activo
        from public.proveedores pv where pv.empresa_id = v_emp
       order by pv.nombre, pv.id limit v_lim offset v_off) t;

  when 'ubicaciones' then
    select coalesce(json_agg(t), '[]') into v from (
      select u.nombre, u.tipo, pa.nombre as depende_de, u.direccion,
             case when u.activa then 'sí' else 'no' end as activa
        from public.ubicaciones u left join public.ubicaciones pa on pa.id = u.parent_id
       where u.empresa_id = v_emp
       order by u.nombre, u.id limit v_lim offset v_off) t;

  when 'categorias' then
    select coalesce(json_agg(t), '[]') into v from (
      select c.nombre, pa.nombre as categoria_padre
        from public.categorias c left join public.categorias pa on pa.id = c.parent_id
       where c.empresa_id = v_emp
       order by c.nombre, c.id limit v_lim offset v_off) t;

  else
    raise exception 'Conjunto de datos inválido';
  end case;

  return v;
end $$;

-- ---------------- 2 · Conservación ----------------
-- Una fila por empresa cuyos datos se borraron: quién, cuándo y cuánto.
create table if not exists public.purgas_empresa (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  actor uuid references public.profiles(id) on delete set null,
  bloqueada_desde timestamptz,
  conteos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.purgas_empresa enable row level security;
drop policy if exists purgas_empresa_select on public.purgas_empresa;
create policy purgas_empresa_select on public.purgas_empresa for select to authenticated
  using ((select public.es_owner()));
revoke all on public.purgas_empresa from anon, authenticated;
grant select on public.purgas_empresa to authenticated;
grant select, insert on public.purgas_empresa to service_role;

-- Empresas bloqueadas, con la fecha desde la que se pueden borrar (solo owner)
create or replace function public.empresas_para_purgar()
returns table (empresa_id uuid, nombre text, plan text, bloqueada_desde timestamptz,
               exportar_hasta timestamptz, borrar_desde timestamptz, purgada timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_owner() then
    raise exception 'Solo el administrador general' using errcode = '42501';
  end if;
  return query
    select e.id, e.nombre, e.plan, b.bloqueo, b.bloqueo + interval '30 days', b.bloqueo + interval '12 months',
           pe.created_at
      from public.empresas e
      cross join lateral (select public._fecha_bloqueo(e.plan, e.prueba_hasta, e.plan_vence, e.dias_gracia) as bloqueo) b
      left join public.purgas_empresa pe on pe.empresa_id = e.id
     where b.bloqueo is not null and b.bloqueo <= now()
       and not exists (select 1 from public.profiles o where o.empresa_id = e.id and o.es_owner)
     order by b.bloqueo;
end $$;

-- Borra los datos del negocio de una empresa bloqueada hace 12 meses o más.
-- Conserva la fila de la empresa, sus cobros y suscripciones (respaldo contable) y bajas_flow.
-- Devuelve los usuarios de la empresa: admin-users los elimina de Auth (y eso borra su perfil).
create or replace function public.purgar_empresa(p_empresa uuid, p_actor uuid, p_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e public.empresas;
  v_bloqueo timestamptz;
  v_usuarios uuid[];
  c jsonb := '{}'::jsonb;
  n integer;
begin
  if not exists (select 1 from public.profiles p where p.id = p_actor and p.es_owner and p.activo) then
    raise exception 'Solo el administrador general puede borrar los datos de una empresa';
  end if;
  select * into e from public.empresas where id = p_empresa for update;
  if not found then raise exception 'Empresa inexistente'; end if;
  if btrim(coalesce(p_nombre, '')) <> e.nombre then
    raise exception 'Escribe el nombre exacto de la empresa para confirmar';
  end if;
  if exists (select 1 from public.purgas_empresa where empresa_id = p_empresa) then
    raise exception 'Los datos de esta empresa ya fueron eliminados';
  end if;
  if exists (select 1 from public.profiles o where o.empresa_id = p_empresa and o.es_owner) then
    raise exception 'No se puede borrar la empresa del administrador general';
  end if;
  v_bloqueo := public._fecha_bloqueo(e.plan, e.prueba_hasta, e.plan_vence, e.dias_gracia);
  if v_bloqueo is null or v_bloqueo + interval '12 months' > now() then
    raise exception 'Los datos se conservan 12 meses desde el bloqueo; aún no se pueden borrar';
  end if;

  -- Orden: primero lo que apunta a productos, ubicaciones y perfiles con RESTRICT
  delete from public.cuenta_items where empresa_id = p_empresa;     get diagnostics n = row_count; c := c || jsonb_build_object('cuenta_items', n);
  delete from public.comandas where empresa_id = p_empresa;         get diagnostics n = row_count; c := c || jsonb_build_object('comandas', n);
  delete from public.cuentas where empresa_id = p_empresa;          get diagnostics n = row_count; c := c || jsonb_build_object('cuentas', n);
  delete from public.mesas where empresa_id = p_empresa;            get diagnostics n = row_count; c := c || jsonb_build_object('mesas', n);
  delete from public.devoluciones where empresa_id = p_empresa;     get diagnostics n = row_count; c := c || jsonb_build_object('devoluciones', n);
  delete from public.vouchers where empresa_id = p_empresa;         get diagnostics n = row_count; c := c || jsonb_build_object('vouchers', n);
  delete from public.ventas where empresa_id = p_empresa;           get diagnostics n = row_count; c := c || jsonb_build_object('ventas', n);
  delete from public.movimientos where empresa_id = p_empresa;      get diagnostics n = row_count; c := c || jsonb_build_object('movimientos', n);
  delete from public.recepciones where empresa_id = p_empresa;      get diagnostics n = row_count; c := c || jsonb_build_object('recepciones', n);
  delete from public.transferencias where empresa_id = p_empresa;   get diagnostics n = row_count; c := c || jsonb_build_object('transferencias', n);
  delete from public.stock where empresa_id = p_empresa;            get diagnostics n = row_count; c := c || jsonb_build_object('stock', n);
  delete from public.producto_presentaciones where empresa_id = p_empresa;
  delete from public.producto_variantes where empresa_id = p_empresa;
  delete from public.productos where empresa_id = p_empresa;        get diagnostics n = row_count; c := c || jsonb_build_object('productos', n);
  delete from public.proveedores where empresa_id = p_empresa;      get diagnostics n = row_count; c := c || jsonb_build_object('proveedores', n);
  delete from public.motivos_salida where empresa_id = p_empresa;
  delete from public.categorias where empresa_id = p_empresa;
  delete from public.unidades_medida where empresa_id = p_empresa;
  delete from public.ubicacion_acceso where empresa_id = p_empresa;
  delete from public.ubicaciones where empresa_id = p_empresa;      get diagnostics n = row_count; c := c || jsonb_build_object('ubicaciones', n);
  delete from public.uso_ia where empresa_id = p_empresa;
  delete from public.empresas_autoregistro where empresa_id = p_empresa;

  select coalesce(array_agg(p.id), '{}') into v_usuarios
    from public.profiles p where p.empresa_id = p_empresa and not p.es_owner;
  c := c || jsonb_build_object('usuarios', coalesce(array_length(v_usuarios, 1), 0));

  insert into public.purgas_empresa (empresa_id, actor, bloqueada_desde, conteos)
  values (p_empresa, p_actor, v_bloqueo, c);

  return jsonb_build_object('conteos', c, 'usuarios', to_jsonb(v_usuarios));
end $$;

revoke execute on function public.exportar_datos(text, integer, uuid) from public, anon;
grant execute on function public.exportar_datos(text, integer, uuid) to authenticated, service_role;
revoke execute on function public.empresas_para_purgar() from public, anon;
grant execute on function public.empresas_para_purgar() to authenticated, service_role;
revoke execute on function public.purgar_empresa(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.purgar_empresa(uuid, uuid, text) to service_role;

-- ============================================================
-- Reversa
-- drop function if exists public.purgar_empresa(uuid, uuid, text);
-- drop function if exists public.empresas_para_purgar();
-- drop function if exists public.exportar_datos(text, integer, uuid);
-- drop table if exists public.purgas_empresa;
-- drop function if exists public._exportacion_permitida(text, timestamptz, timestamptz, integer);
-- drop function if exists public._fecha_bloqueo(text, timestamptz, timestamptz, integer);
-- ============================================================
