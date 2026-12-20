-- ============================================================
-- Mi Socio Pyme · 0033 · Planes escalonados y cambio de plan en autoservicio
-- 1) Topes nuevos para empujar hacia Socio Pro Max (precios sin cambio):
--      Socio         1 local · 2 usuarios · 150 productos · solo tienda (sin bodega, mesas ni cocina) · asistente 5/día
--      Socio Pro     3 locales · 6 usuarios · 1.500 productos · todo salvo nada · asistente 30/día
--      Socio Pro Max sin límites · asistente 150/día
--    Lo que ya existe sobre un tope no se borra (los triggers de 0027 solo impiden crear más).
--    Las empresas de nivel Socio y Socio Pro reciben los módulos y el asistente nuevos.
-- 2) Cambio de plan con la suscripción vigente, sin pasar por ventas:
--      - Flow cobra el plan nuevo desde el próximo cobro (la Edge Function programa el cambio
--        con startDateOfNewPlan; Flow no deja cambiar con un cobro pendiente).
--      - Subir: los topes y módulos del nivel nuevo rigen al tiro (flow_confirmar_cambio).
--      - Bajar o cambiar solo la periodicidad: queda programado y se aplica con el primer cobro
--        pagado del plan nuevo (flow_registrar_cobro). Hasta entonces conserva lo pagado.
--      - suscripciones_flow.nivel / periodo / flow_plan_id siguen siendo lo que Flow cobra hoy;
--        *_siguiente es lo que cobrará desde cambio_desde.
--      - Con un cambio pendiente no se pide otro: solo se anula si era una bajada.
-- Reversa: al final del archivo.
-- Pruebas: supabase/pruebas/niveles.sql y supabase/pruebas/suscripcion_flow.sql
-- ============================================================

-- ---------------- 1 · Topes y módulos nuevos ----------------
update public.planes_ia set mensajes_dia_empresa = 5  where plan = 'basico';
update public.planes_ia set mensajes_dia_empresa = 30 where plan = 'pro';

update public.niveles_plan
   set max_productos = 150, max_ubicaciones = 1, max_usuarios = 2,
       modulos = array['dashboard','pos','salidas','ingreso','inventario','productos','movimientos','reportes','usuarios','configuracion']
 where nivel = 's';
update public.niveles_plan
   set max_productos = 1500, max_ubicaciones = 3, max_usuarios = 6
 where nivel = 'm';

-- Empresas en un nivel estándar: módulos y asistente del catálogo nuevo (topes: los lee _topes_empresa)
update public.empresas e
   set modulos = public._modulos_nivel(e.nivel, e.tipo_negocio),
       plan_ia = (select n.plan_ia from public.niveles_plan n where n.nivel = e.nivel)
 where e.nivel in ('s', 'm');

-- ---------------- 2 · Cambio programado en la suscripción ----------------
alter table public.suscripciones_flow
  add column if not exists nivel_siguiente text,
  add column if not exists periodo_siguiente text,
  add column if not exists plan_siguiente text,
  -- Inicio del período que Flow cobra con el plan nuevo
  add column if not exists cambio_desde timestamptz;
alter table public.suscripciones_flow drop constraint if exists suscripciones_flow_siguiente_check;
alter table public.suscripciones_flow
  add constraint suscripciones_flow_siguiente_check check (
    (nivel_siguiente is null and periodo_siguiente is null and plan_siguiente is null and cambio_desde is null)
    or (nivel_siguiente in ('s', 'm', 'l') and periodo_siguiente in ('mensual', 'anual')
        and (periodo_siguiente <> 'anual' or nivel_siguiente = 'l')
        and plan_siguiente ~ '^msp-(s|m|l)-(mensual|anual)-[0-9]+$'
        and cambio_desde is not null));

-- La bitácora de avisos registra también los cambios de plan
alter table public.eventos_flow drop constraint if exists eventos_flow_tipo_check;
alter table public.eventos_flow
  add constraint eventos_flow_tipo_check check (tipo in ('tarjeta', 'cobro', 'sincronizacion', 'cancelacion', 'cambio_plan'));

-- Orden de un nivel estándar (1 = Socio); null si no es estándar
create or replace function public._orden_nivel(p_nivel text)
returns integer language sql stable security definer set search_path = public as $$
  select orden from public.niveles_plan where nivel = p_nivel;
$$;

-- ---------------- 2a · Validar el cambio ----------------
-- Quién y qué. No escribe nada: la Edge Function primero programa el cambio en Flow.
create or replace function public.flow_preparar_cambio(
  p_empresa uuid, p_actor uuid, p_nivel text, p_periodo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e public.empresas;
  n public.niveles_plan;
  s public.suscripciones_flow;
  v_monto integer;
  v_tipo text;
begin
  select * into e from public.empresas where id = p_empresa;
  if not found then raise exception 'Empresa inexistente'; end if;
  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor and p.activo
       and (p.es_owner or (p.role = 'admin' and p.empresa_id = p_empresa))) then
    raise exception 'Solo el administrador de la empresa puede cambiar el plan';
  end if;
  if p_nivel is null or p_nivel not in ('s', 'm', 'l') then raise exception 'Plan inválido'; end if;
  if p_periodo is null or p_periodo not in ('mensual', 'anual') then raise exception 'Período inválido'; end if;
  if p_periodo = 'anual' and p_nivel <> 'l' then raise exception 'El plan anual es solo Socio Pro Max'; end if;
  if e.nivel = 'medida' then
    raise exception 'Tu plan es a medida: escríbenos para cambiarlo';
  end if;

  select * into s from public.suscripciones_flow where empresa_id = p_empresa;
  if not found or s.estado not in ('activa', 'morosa') or s.flow_subscription_id is null then
    raise exception 'Tu empresa no tiene una suscripción activa. Contrata un plan.';
  end if;
  if s.estado = 'morosa' then
    raise exception 'El último cobro fue rechazado. Regulariza el pago antes de cambiar de plan.';
  end if;
  if s.cancela_al_vencer then
    raise exception 'Tu suscripción termina al vencer el período. Contrata de nuevo cuando termine.';
  end if;
  if s.nivel_siguiente is not null then
    raise exception 'Ya tienes un cambio de plan programado para el próximo cobro.';
  end if;
  if s.nivel = p_nivel and s.periodo = p_periodo then
    raise exception 'Ya tienes ese plan.';
  end if;

  select * into n from public.niveles_plan where nivel = p_nivel;
  v_monto := case p_periodo when 'mensual' then n.precio_mensual else n.precio_anual end;
  if v_monto is null or v_monto <= 0 then
    raise exception 'Ese plan no está disponible para contratar en línea';
  end if;
  -- Subir = nivel más alto: rige al tiro. Bajar o cambiar solo la periodicidad: al próximo cobro.
  v_tipo := case when public._orden_nivel(p_nivel) > public._orden_nivel(s.nivel) then 'subida' else 'programado' end;

  return jsonb_build_object(
    'tipo', v_tipo,
    'nivel', p_nivel,
    'nivel_nombre', n.nombre,
    'periodo', p_periodo,
    'monto', v_monto,
    'flow_plan_id', format('msp-%s-%s-%s', p_nivel, p_periodo, v_monto),
    'flow_subscription_id', s.flow_subscription_id);
end $$;

-- ---------------- 2b · Constancia del cambio ya programado en Flow ----------------
-- Subida: aplica el nivel al tiro. Programado: solo deja el cambio pendiente.
create or replace function public.flow_confirmar_cambio(
  p_subscription text, p_nivel text, p_periodo text, p_plan text, p_desde timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.suscripciones_flow;
  v_emp uuid;
  v_subida boolean;
begin
  if p_desde is null then raise exception 'Falta la fecha del cambio'; end if;
  if p_plan is null or p_plan !~ '^msp-(s|m|l)-(mensual|anual)-[0-9]+$'
     or p_plan not like 'msp-' || p_nivel || '-' || p_periodo || '-%' then
    raise exception 'Identificador de plan inválido';
  end if;
  -- Mismo orden de bloqueo que flow_registrar_cobro: empresa y luego suscripción
  select empresa_id into v_emp from public.suscripciones_flow where flow_subscription_id = p_subscription;
  if v_emp is null then raise exception 'Suscripción de Flow desconocida'; end if;
  perform 1 from public.empresas where id = v_emp for update;
  select * into s from public.suscripciones_flow where flow_subscription_id = p_subscription for update;
  if s.estado <> 'activa' then raise exception 'La suscripción no está activa'; end if;
  if s.nivel_siguiente is not null then raise exception 'Ya hay un cambio de plan programado'; end if;

  v_subida := public._orden_nivel(p_nivel) > public._orden_nivel(s.nivel);
  -- Lanza el error de validación de la tabla si el par nivel/período no es válido
  update public.suscripciones_flow
     set nivel_siguiente = p_nivel, periodo_siguiente = p_periodo, plan_siguiente = p_plan,
         cambio_desde = p_desde, updated_at = now()
   where id = s.id;

  if v_subida and (select nivel from public.empresas where id = v_emp) is distinct from p_nivel then
    perform public.aplicar_nivel(v_emp, p_nivel);
  end if;
  return jsonb_build_object('empresa_id', v_emp, 'tipo', case when v_subida then 'subida' else 'programado' end,
                            'desde', p_desde);
end $$;

-- ---------------- 2c · Anular un cambio programado (solo bajadas) ----------------
-- Tras changePlanCancel en Flow. Una subida ya aplicada no se anula: se baja con otro cambio
-- después del próximo cobro.
create or replace function public.flow_anular_cambio(p_empresa uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.suscripciones_flow;
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor and p.activo
       and (p.es_owner or (p.role = 'admin' and p.empresa_id = p_empresa))) then
    raise exception 'Solo el administrador de la empresa puede cambiar el plan';
  end if;
  select * into s from public.suscripciones_flow where empresa_id = p_empresa for update;
  if not found or s.nivel_siguiente is null then raise exception 'No hay un cambio de plan programado'; end if;
  if public._orden_nivel(s.nivel_siguiente) > public._orden_nivel(s.nivel) then
    raise exception 'La subida de plan ya está aplicada y no se puede anular.';
  end if;
  update public.suscripciones_flow
     set nivel_siguiente = null, periodo_siguiente = null, plan_siguiente = null, cambio_desde = null,
         updated_at = now()
   where id = s.id;
  return jsonb_build_object('empresa_id', p_empresa, 'flow_subscription_id', s.flow_subscription_id);
end $$;

-- ---------------- 2d · Registrar un cobro: aplica el cambio programado ----------------
-- Igual que 0030, más: el primer cobro pagado cuyo período empieza en el cambio programado
-- (un día de tolerancia por la hora de Chile) pasa la suscripción al plan nuevo y aplica su nivel.
create or replace function public.flow_registrar_cobro(
  p_subscription text, p_invoice bigint, p_monto integer,
  p_desde timestamptz, p_hasta timestamptz, p_estado text,
  p_intentos integer default 0, p_error text default null, p_orden bigint default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.suscripciones_flow;
  e public.empresas;
  c public.cobros_flow;
  v_emp uuid;
  v_vence timestamptz;
  v_cambio boolean := false;
begin
  if p_estado is null or p_estado not in ('pendiente', 'pagado', 'fallido', 'anulado') then
    raise exception 'Estado de cobro inválido';
  end if;
  if p_invoice is null then raise exception 'Falta el número de importe'; end if;

  select empresa_id into v_emp from public.suscripciones_flow where flow_subscription_id = p_subscription;
  if v_emp is null then raise exception 'Suscripción de Flow desconocida'; end if;
  select * into e from public.empresas where id = v_emp for update;
  select * into s from public.suscripciones_flow where flow_subscription_id = p_subscription for update;
  if not found then raise exception 'Suscripción de Flow desconocida'; end if;

  select * into c from public.cobros_flow where flow_invoice_id = p_invoice for update;
  if found then
    if c.suscripcion_id <> s.id then raise exception 'El importe pertenece a otra suscripción'; end if;
    if c.estado = 'pagado' then
      return jsonb_build_object('empresa_id', v_emp, 'aplicado', false, 'estado', 'pagado', 'vence', e.plan_vence);
    end if;
  end if;

  -- Cobro pagado del período del plan nuevo: la suscripción pasa a ese plan
  if p_estado = 'pagado' and s.nivel_siguiente is not null and p_desde >= s.cambio_desde - interval '1 day' then
    update public.suscripciones_flow
       set nivel = nivel_siguiente, periodo = periodo_siguiente, flow_plan_id = plan_siguiente,
           nivel_siguiente = null, periodo_siguiente = null, plan_siguiente = null, cambio_desde = null,
           updated_at = now()
     where id = s.id
    returning * into s;
    v_cambio := true;
  end if;

  if c.id is not null then
    update public.cobros_flow
       set estado = p_estado, monto = p_monto, periodo_desde = p_desde, periodo_hasta = p_hasta,
           nivel = s.nivel, periodo = s.periodo,
           intentos = coalesce(p_intentos, 0), error = nullif(left(btrim(p_error), 300), ''),
           flow_orden = coalesce(p_orden, flow_orden),
           pagado_en = case when p_estado = 'pagado' then now() end, updated_at = now()
     where id = c.id;
  else
    insert into public.cobros_flow
      (empresa_id, suscripcion_id, flow_invoice_id, flow_orden, nivel, periodo, monto,
       periodo_desde, periodo_hasta, estado, intentos, error, pagado_en)
    values
      (v_emp, s.id, p_invoice, p_orden, s.nivel, s.periodo, p_monto,
       p_desde, p_hasta, p_estado, coalesce(p_intentos, 0), nullif(left(btrim(p_error), 300), ''),
       case when p_estado = 'pagado' then now() end);
  end if;

  if p_estado = 'fallido' then
    update public.suscripciones_flow set estado = 'morosa', updated_at = now()
     where id = s.id and estado = 'activa';
    return jsonb_build_object('empresa_id', v_emp, 'aplicado', false, 'estado', 'fallido', 'vence', e.plan_vence);
  end if;
  if p_estado <> 'pagado' then
    return jsonb_build_object('empresa_id', v_emp, 'aplicado', false, 'estado', p_estado, 'vence', e.plan_vence);
  end if;

  if e.plan <> 'dueno' then
    v_vence := greatest(coalesce(e.plan_vence, p_hasta), p_hasta);
    if s.periodo = 'anual' and e.nivel is distinct from 'l' then
      perform public.aplicar_nivel(v_emp, 'l');
    end if;
    update public.empresas
       set plan = s.periodo, prueba_hasta = null,
           plan_inicio = case when e.plan in ('mensual', 'anual') then coalesce(e.plan_inicio, p_desde) else p_desde end,
           plan_vence = v_vence
     where id = v_emp;
    -- Primer cobro o cambio de plan: el nivel contratado (las renovaciones respetan un ajuste manual)
    if (not s.nivel_aplicado or v_cambio)
       and (select nivel from public.empresas where id = v_emp) is distinct from s.nivel then
      perform public.aplicar_nivel(v_emp, s.nivel);
    end if;
  else
    v_vence := null;
  end if;

  insert into public.pagos_plan (empresa_id, plan, periodo_desde, periodo_hasta, nota, registrado_por)
  values (v_emp, s.periodo, p_desde, p_hasta, 'Flow · importe ' || p_invoice, null);
  update public.suscripciones_flow
     set estado = case when estado = 'cancelada' then estado else 'activa' end,
         nivel_aplicado = true, updated_at = now()
   where id = s.id;

  return jsonb_build_object('empresa_id', v_emp, 'aplicado', true, 'estado', 'pagado', 'vence', v_vence,
                            'cambio_aplicado', v_cambio);
end $$;

-- ---------------- 2e · Cancelar o terminar la suscripción descarta el cambio pendiente ----------------
-- Una subida aplicada y nunca cobrada se devuelve al nivel pagado: subir y cancelar no regala
-- el plan más alto hasta el vencimiento.
create or replace function public.flow_sincronizar_suscripcion(
  p_subscription text, p_estado text, p_proximo timestamptz default null,
  p_cancela_al_vencer boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.suscripciones_flow;
  v_emp uuid;
  v_termina boolean;
begin
  if p_estado is null or p_estado not in ('activa', 'morosa', 'cancelada') then
    raise exception 'Estado de suscripción inválido';
  end if;
  -- Mismo orden de bloqueo que flow_registrar_cobro: empresa y luego suscripción
  select empresa_id into v_emp from public.suscripciones_flow where flow_subscription_id = p_subscription;
  if v_emp is null then raise exception 'Suscripción de Flow desconocida'; end if;
  perform 1 from public.empresas where id = v_emp for update;
  select * into s from public.suscripciones_flow where flow_subscription_id = p_subscription for update;
  if not found then raise exception 'Suscripción de Flow desconocida'; end if;
  v_termina := p_estado = 'cancelada' or coalesce(p_cancela_al_vencer, false);

  if v_termina and s.nivel_siguiente is not null
     and public._orden_nivel(s.nivel_siguiente) > public._orden_nivel(s.nivel)
     and (select nivel from public.empresas where id = v_emp) = s.nivel_siguiente then
    perform public.aplicar_nivel(v_emp, s.nivel);
  end if;

  update public.suscripciones_flow
     set estado = p_estado,
         proximo_cobro = case when p_estado = 'cancelada' then null else coalesce(p_proximo, proximo_cobro) end,
         cancela_al_vencer = case when p_estado = 'cancelada' then false
                                  else coalesce(p_cancela_al_vencer, cancela_al_vencer) end,
         nivel_siguiente = case when v_termina then null else nivel_siguiente end,
         periodo_siguiente = case when v_termina then null else periodo_siguiente end,
         plan_siguiente = case when v_termina then null else plan_siguiente end,
         cambio_desde = case when v_termina then null else cambio_desde end,
         updated_at = now()
   where id = s.id;
  return jsonb_build_object('empresa_id', s.empresa_id, 'estado', p_estado);
end $$;

-- ---------------- Permisos: solo la Edge Function ----------------
revoke execute on function public._orden_nivel(text) from public, anon, authenticated;
revoke execute on function public.flow_preparar_cambio(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.flow_confirmar_cambio(text, text, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.flow_anular_cambio(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.flow_registrar_cobro(text, bigint, integer, timestamptz, timestamptz, text, integer, text, bigint) from public, anon, authenticated;
revoke execute on function public.flow_sincronizar_suscripcion(text, text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public._orden_nivel(text) to service_role;
grant execute on function public.flow_preparar_cambio(uuid, uuid, text, text) to service_role;
grant execute on function public.flow_confirmar_cambio(text, text, text, text, timestamptz) to service_role;
grant execute on function public.flow_anular_cambio(uuid, uuid) to service_role;
grant execute on function public.flow_registrar_cobro(text, bigint, integer, timestamptz, timestamptz, text, integer, text, bigint) to service_role;
grant execute on function public.flow_sincronizar_suscripcion(text, text, timestamptz, boolean) to service_role;

-- ============================================================
-- Reversa (manual):
--   update public.planes_ia set mensajes_dia_empresa = 8 where plan = 'basico';
--   update public.planes_ia set mensajes_dia_empresa = 40 where plan = 'pro';
--   update public.niveles_plan set max_productos = 200, max_ubicaciones = 2, max_usuarios = 3,
--     modulos = array_append(array_remove(modulos, 'movimientos'), 'bodega') || array['movimientos']  -- revisar orden
--     where nivel = 's';
--   update public.niveles_plan set max_productos = 2000, max_ubicaciones = 5, max_usuarios = 8 where nivel = 'm';
--   update public.empresas e set modulos = public._modulos_nivel(e.nivel, e.tipo_negocio),
--     plan_ia = (select plan_ia from public.niveles_plan n where n.nivel = e.nivel) where e.nivel in ('s', 'm');
--   Volver a crear flow_registrar_cobro y flow_sincronizar_suscripcion desde 0030.
--   drop function public.flow_preparar_cambio(uuid, uuid, text, text);
--   drop function public.flow_confirmar_cambio(text, text, text, text, timestamptz);
--   drop function public.flow_anular_cambio(uuid, uuid);
--   drop function public._orden_nivel(text);
--   delete from public.eventos_flow where tipo = 'cambio_plan';
--   alter table public.eventos_flow drop constraint eventos_flow_tipo_check, add constraint eventos_flow_tipo_check
--     check (tipo in ('tarjeta', 'cobro', 'sincronizacion', 'cancelacion'));
--   alter table public.suscripciones_flow drop constraint suscripciones_flow_siguiente_check,
--     drop column nivel_siguiente, drop column periodo_siguiente, drop column plan_siguiente, drop column cambio_desde;
-- ============================================================
