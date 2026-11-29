-- ============================================================
-- Mi Socio Pyme · 0034 · Retención al cancelar y reactivar la suscripción
-- 1) Cancelar pide el motivo y, antes de confirmar, ofrece 30 % de descuento por 2 cobros
--    (una sola vez por empresa, solo plan mensual). Cada decisión queda en bajas_flow para
--    saber por qué se van y cuántos se quedan con la oferta.
-- 2) Reactivar: con la cancelación programada (cancela_al_vencer) la empresa puede volver a
--    activar el cobro automático, con el mismo plan u otro, sin registrar otra tarjeta.
--    Flow no deshace una cancelación: la Edge Function crea una suscripción nueva para el mismo
--    cliente que parte el último día del período pagado, y la base pasa a seguir esa.
--    Mismo plan: queda igual. Otro plan: igual que un cambio de 0033 (subida al tiro, bajada
--    o cambio de período con el primer cobro pagado de la suscripción nueva).
-- Reversa: al final del archivo.
-- Pruebas: supabase/pruebas/retencion.sql
-- ============================================================

-- ---------------- 1 · Motivos de baja y ofertas ----------------
create table if not exists public.bajas_flow (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  actor uuid references public.profiles(id) on delete set null,
  motivo text not null check (motivo in
    ('precio', 'no_uso', 'faltan_funciones', 'dificil', 'otro_sistema', 'cierre', 'temporal', 'otro')),
  detalle text check (detalle is null or char_length(detalle) <= 500),
  resultado text not null check (resultado in ('acepto_oferta', 'cancelo')),
  created_at timestamptz not null default now()
);
create index if not exists idx_bajas_flow_empresa on public.bajas_flow (empresa_id, created_at desc);
-- La oferta se acepta una sola vez por empresa
create unique index if not exists uq_bajas_flow_oferta on public.bajas_flow (empresa_id) where resultado = 'acepto_oferta';

alter table public.bajas_flow enable row level security;
drop policy if exists bajas_flow_select on public.bajas_flow;
create policy bajas_flow_select on public.bajas_flow for select to authenticated
  using ((select public.es_owner())
         or ((select public.es_activo()) and public.es_admin_empresa(empresa_id)));
revoke all on public.bajas_flow from anon, authenticated;
grant select on public.bajas_flow to authenticated;
grant select, insert, delete on public.bajas_flow to service_role;

alter table public.eventos_flow drop constraint if exists eventos_flow_tipo_check;
alter table public.eventos_flow
  add constraint eventos_flow_tipo_check check (tipo in
    ('tarjeta', 'cobro', 'sincronizacion', 'cancelacion', 'cambio_plan', 'retencion', 'reactivacion'));

-- ---------------- 1a · Registrar la decisión ----------------
-- Valida quién y en qué estado. La Edge Function llama a Flow después (cancelar o aplicar el
-- cupón) y, si Flow falla, borra esta fila. Devuelve la suscripción de Flow.
create or replace function public.flow_registrar_baja(
  p_empresa uuid, p_actor uuid, p_motivo text, p_detalle text, p_resultado text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.suscripciones_flow;
  v_id uuid;
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor and p.activo
       and (p.es_owner or (p.role = 'admin' and p.empresa_id = p_empresa))) then
    raise exception 'Solo el administrador de la empresa puede gestionar la suscripción';
  end if;
  if p_motivo is null or p_motivo not in
     ('precio', 'no_uso', 'faltan_funciones', 'dificil', 'otro_sistema', 'cierre', 'temporal', 'otro') then
    raise exception 'Cuéntanos por qué quieres cancelar';
  end if;
  if p_motivo = 'otro' and nullif(btrim(p_detalle), '') is null then
    raise exception 'Cuéntanos brevemente el motivo';
  end if;
  if p_resultado is null or p_resultado not in ('acepto_oferta', 'cancelo') then
    raise exception 'Resultado inválido';
  end if;

  select * into s from public.suscripciones_flow where empresa_id = p_empresa for update;
  if not found or s.estado not in ('activa', 'morosa') or s.flow_subscription_id is null then
    raise exception 'No hay una suscripción para cancelar';
  end if;
  if s.cancela_al_vencer then raise exception 'La suscripción ya está cancelada'; end if;

  if p_resultado = 'acepto_oferta' then
    if s.periodo <> 'mensual' then raise exception 'La oferta es solo para el plan mensual'; end if;
    if exists (select 1 from public.bajas_flow where empresa_id = p_empresa and resultado = 'acepto_oferta') then
      raise exception 'Tu empresa ya usó esta oferta';
    end if;
  end if;

  insert into public.bajas_flow (empresa_id, actor, motivo, detalle, resultado)
  values (p_empresa, p_actor, p_motivo, nullif(left(btrim(p_detalle), 500), ''), p_resultado)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'flow_subscription_id', s.flow_subscription_id);
end $$;

-- ---------------- 2a · Validar la reactivación ----------------
-- No escribe nada: la Edge Function primero crea la suscripción nueva en Flow.
create or replace function public.flow_preparar_reactivacion(
  p_empresa uuid, p_actor uuid, p_nivel text, p_periodo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  e public.empresas;
  n public.niveles_plan;
  s public.suscripciones_flow;
  v_monto integer;
begin
  select * into e from public.empresas where id = p_empresa;
  if not found then raise exception 'Empresa inexistente'; end if;
  if not exists (
    select 1 from public.profiles p
     where p.id = p_actor and p.activo
       and (p.es_owner or (p.role = 'admin' and p.empresa_id = p_empresa))) then
    raise exception 'Solo el administrador de la empresa puede gestionar la suscripción';
  end if;
  if p_nivel is null or p_nivel not in ('s', 'm', 'l') then raise exception 'Plan inválido'; end if;
  if p_periodo is null or p_periodo not in ('mensual', 'anual') then raise exception 'Período inválido'; end if;
  if p_periodo = 'anual' and p_nivel <> 'l' then raise exception 'El plan anual es solo Socio Pro Max'; end if;
  if e.nivel = 'medida' then raise exception 'Tu plan es a medida: escríbenos para cambiarlo'; end if;

  select * into s from public.suscripciones_flow where empresa_id = p_empresa;
  if not found or s.estado <> 'activa' or not s.cancela_al_vencer
     or s.flow_subscription_id is null or s.flow_customer_id is null then
    raise exception 'Tu suscripción no está cancelada';
  end if;

  select * into n from public.niveles_plan where nivel = p_nivel;
  v_monto := case p_periodo when 'mensual' then n.precio_mensual else n.precio_anual end;
  if v_monto is null or v_monto <= 0 then
    raise exception 'Ese plan no está disponible para contratar en línea';
  end if;

  return jsonb_build_object(
    'nivel', p_nivel,
    'nivel_nombre', n.nombre,
    'periodo', p_periodo,
    'monto', v_monto,
    'flow_plan_id', format('msp-%s-%s-%s', p_nivel, p_periodo, v_monto),
    'flow_customer_id', s.flow_customer_id,
    'flow_subscription_id', s.flow_subscription_id);
end $$;

-- ---------------- 2b · Constancia de la suscripción nueva ----------------
-- p_anterior evita pisar una reactivación hecha en paralelo. p_desde = primer cobro de la nueva.
create or replace function public.flow_confirmar_reactivacion(
  p_empresa uuid, p_anterior text, p_nueva text, p_nivel text, p_periodo text, p_plan text, p_desde timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.suscripciones_flow;
  v_mismo boolean;
  v_subida boolean;
begin
  if nullif(btrim(p_nueva), '') is null then raise exception 'Falta la suscripción de Flow'; end if;
  if p_desde is null then raise exception 'Falta la fecha del primer cobro'; end if;
  if p_plan is null or p_plan !~ '^msp-(s|m|l)-(mensual|anual)-[0-9]+$'
     or p_plan not like 'msp-' || p_nivel || '-' || p_periodo || '-%' then
    raise exception 'Identificador de plan inválido';
  end if;
  -- Mismo orden de bloqueo que flow_registrar_cobro: empresa y luego suscripción
  perform 1 from public.empresas where id = p_empresa for update;
  select * into s from public.suscripciones_flow where empresa_id = p_empresa for update;
  if not found or s.flow_subscription_id is distinct from p_anterior
     or s.estado <> 'activa' or not s.cancela_al_vencer then
    raise exception 'La suscripción cambió mientras se reactivaba';
  end if;

  v_mismo := s.nivel = p_nivel and s.periodo = p_periodo;
  v_subida := public._orden_nivel(p_nivel) > public._orden_nivel(s.nivel);
  -- Lanza el error de validación de la tabla si el par nivel/período no es válido
  update public.suscripciones_flow
     set flow_subscription_id = btrim(p_nueva), cancela_al_vencer = false, proximo_cobro = p_desde,
         flow_plan_id = case when v_mismo then p_plan else flow_plan_id end,
         nivel_siguiente = case when v_mismo then null else p_nivel end,
         periodo_siguiente = case when v_mismo then null else p_periodo end,
         plan_siguiente = case when v_mismo then null else p_plan end,
         cambio_desde = case when v_mismo then null else p_desde end,
         updated_at = now()
   where id = s.id;

  if v_subida and (select nivel from public.empresas where id = p_empresa) is distinct from p_nivel then
    perform public.aplicar_nivel(p_empresa, p_nivel);
  end if;
  return jsonb_build_object('empresa_id', p_empresa,
                            'tipo', case when v_mismo then 'mismo' when v_subida then 'subida' else 'programado' end,
                            'desde', p_desde);
end $$;

-- ---------------- Permisos: solo la Edge Function ----------------
revoke execute on function public.flow_registrar_baja(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.flow_preparar_reactivacion(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.flow_confirmar_reactivacion(uuid, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.flow_registrar_baja(uuid, uuid, text, text, text) to service_role;
grant execute on function public.flow_preparar_reactivacion(uuid, uuid, text, text) to service_role;
grant execute on function public.flow_confirmar_reactivacion(uuid, text, text, text, text, text, timestamptz) to service_role;

-- ============================================================
-- Reversa (manual):
--   drop function public.flow_confirmar_reactivacion(uuid, text, text, text, text, text, timestamptz);
--   drop function public.flow_preparar_reactivacion(uuid, uuid, text, text);
--   drop function public.flow_registrar_baja(uuid, uuid, text, text, text);
--   drop table public.bajas_flow;
--   delete from public.eventos_flow where tipo in ('retencion', 'reactivacion');
--   alter table public.eventos_flow drop constraint eventos_flow_tipo_check, add constraint eventos_flow_tipo_check
--     check (tipo in ('tarjeta', 'cobro', 'sincronizacion', 'cancelacion', 'cambio_plan'));
-- ============================================================
