-- ============================================================
-- 0032 · Registro autónomo desde la landing (prueba gratis sin WhatsApp)
--
-- - empresas_autoregistro: marca las empresas creadas por la función `registro`
--   y guarda el contacto. Tabla aparte (no una columna en empresas) para que un
--   admin de empresa no pueda quitarse la marca: solo service_role escribe.
-- - registro_intentos + registro_permitido(): tope de registros por IP y por
--   correo (huellas HMAC, sin guardar la IP ni el correo en claro).
-- - _estado_ia: mientras dure la prueba, una empresa autorregistrada usa el tope
--   diario del asistente del plan 'basico' (8), aunque el nivel sea Socio Pro.
--   Al pagar (plan distinto de 'prueba') vuelve el tope de su nivel.
-- Reversa al final del archivo.
-- ============================================================

-- ---------------- Empresas autorregistradas ----------------
create table if not exists public.empresas_autoregistro (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  contacto_nombre text not null check (char_length(contacto_nombre) between 1 and 120),
  contacto_telefono text check (contacto_telefono is null or char_length(contacto_telefono) <= 30),
  created_at timestamptz not null default now()
);
alter table public.empresas_autoregistro enable row level security;
revoke all on public.empresas_autoregistro from public, anon, authenticated;
grant select, insert, update, delete on public.empresas_autoregistro to service_role;

-- El administrador general puede ver el contacto (panel de empresas); nadie más.
drop policy if exists autoregistro_owner_lee on public.empresas_autoregistro;
create policy autoregistro_owner_lee on public.empresas_autoregistro
  for select to authenticated using (public.es_owner());
grant select on public.empresas_autoregistro to authenticated;

-- ---------------- Tope de intentos ----------------
create table if not exists public.registro_intentos (
  id bigint generated always as identity primary key,
  ip_huella text not null,
  email_huella text not null,
  created_at timestamptz not null default now()
);
create index if not exists registro_intentos_ip_idx on public.registro_intentos (ip_huella, created_at);
create index if not exists registro_intentos_email_idx on public.registro_intentos (email_huella, created_at);
alter table public.registro_intentos enable row level security;
revoke all on public.registro_intentos from public, anon, authenticated;
grant select, insert, delete on public.registro_intentos to service_role;

/**
 * Anota un intento y dice si se permite: como máximo 3 por IP y 2 por correo en 24 h.
 * Limpia los intentos de más de 7 días. Solo la llama la función `registro`.
 */
create or replace function public.registro_permitido(p_ip_huella text, p_email_huella text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_ip int;
  v_email int;
begin
  if coalesce(p_ip_huella, '') = '' or coalesce(p_email_huella, '') = '' then
    raise exception 'Faltan huellas';
  end if;
  -- Dos registros simultáneos desde la misma IP no se saltan el tope
  perform pg_advisory_xact_lock(hashtext('registro:' || p_ip_huella));
  delete from public.registro_intentos where created_at < now() - interval '7 days';
  select count(*) into v_ip from public.registro_intentos
   where ip_huella = p_ip_huella and created_at > now() - interval '24 hours';
  select count(*) into v_email from public.registro_intentos
   where email_huella = p_email_huella and created_at > now() - interval '24 hours';
  if v_ip >= 3 or v_email >= 2 then
    return false;
  end if;
  insert into public.registro_intentos (ip_huella, email_huella) values (p_ip_huella, p_email_huella);
  return true;
end $$;
revoke execute on function public.registro_permitido(text, text) from public, anon, authenticated;
grant execute on function public.registro_permitido(text, text) to service_role;

-- ---------------- Asistente: tope reducido en la prueba autorregistrada ----------------
-- Igual que 0027, salvo v_tope_empresa.
create or replace function public._estado_ia(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  e public.empresas;
  pl public.planes_ia;
  v_hoy date := public.hoy_negocio();
  v_nu int;
  v_ne int;
  v_motivo text;
  v_nivel text;
  v_tope_empresa int;
begin
  select * into p from public.profiles where id = p_user;
  if not found or not p.activo then
    return jsonb_build_object('permitido', false, 'motivo', 'Tu cuenta está inactiva.');
  end if;
  if p.empresa_id is null then
    return jsonb_build_object('permitido', false, 'motivo', 'Tu cuenta no pertenece a una empresa.');
  end if;
  select * into e from public.empresas where id = p.empresa_id;
  if e.plan_ia is null then
    return jsonb_build_object('permitido', false,
      'motivo', 'Tu empresa no tiene el asistente activado. Pídelo al administrador del sistema.');
  end if;
  select * into pl from public.planes_ia where plan = e.plan_ia;
  v_nivel := coalesce((select nombre from public._topes_empresa(e.id)), pl.nombre);
  v_tope_empresa := pl.mensajes_dia_empresa;
  if e.plan = 'prueba' and exists (select 1 from public.empresas_autoregistro a where a.empresa_id = e.id) then
    v_tope_empresa := least(v_tope_empresa,
      coalesce((select mensajes_dia_empresa from public.planes_ia where plan = 'basico'), v_tope_empresa));
  end if;
  select coalesce(sum(mensajes), 0) into v_ne from public.uso_ia where empresa_id = e.id and dia = v_hoy;
  select coalesce(sum(mensajes), 0) into v_nu from public.uso_ia where user_id = p_user and dia = v_hoy;

  if not p.es_owner and not public._plan_vigente(e.plan, e.prueba_hasta, e.plan_vence, e.dias_gracia) then
    v_motivo := case when e.plan = 'prueba'
      then 'Tu período de prueba terminó. El administrador de tu empresa puede activar un plan en Configuración → Plan y suscripción.'
      else 'La suscripción de tu empresa está vencida. El administrador de tu empresa puede renovarla en Configuración → Plan y suscripción.' end;
  elsif not public._evaluar_cap(p.es_owner, p.role, p.puesto, p.permissions, e.modulos, 'asistente.usar') then
    v_motivo := 'No tienes permiso para usar el asistente. Pídelo al administrador de tu empresa.';
  elsif not p.es_owner and pl.mensajes_dia_usuario is not null and v_nu >= pl.mensajes_dia_usuario then
    v_motivo := format('Usaste tus %s mensajes de hoy. Mañana se renuevan.', pl.mensajes_dia_usuario);
  elsif not p.es_owner and v_ne >= v_tope_empresa then
    v_motivo := case when v_tope_empresa < pl.mensajes_dia_empresa
      then format('Tu empresa usó los %s mensajes de hoy de la prueba gratis. Mañana se renuevan, o activa tu plan para tener %s al día.',
                  v_tope_empresa, pl.mensajes_dia_empresa)
      else format('Tu empresa usó los %s mensajes de hoy del plan %s. Mañana se renuevan.',
                  v_tope_empresa, v_nivel) end;
  end if;

  return jsonb_build_object(
    'permitido', v_motivo is null,
    'motivo', v_motivo,
    'empresa_id', e.id,
    'plan', pl.plan,
    'plan_nombre', v_nivel,
    'nivel', e.nivel,
    'usados_usuario', v_nu,
    'tope_usuario', pl.mensajes_dia_usuario,
    'usados_empresa', v_ne,
    'tope_empresa', v_tope_empresa);
end $$;

revoke execute on function public._estado_ia(uuid) from public, anon, authenticated;

-- ============================================================
-- Reversa (manual):
--   restaurar _estado_ia desde 0027_niveles_plan.sql (sección «Asistente»);
--   drop function if exists public.registro_permitido(text, text);
--   drop table if exists public.registro_intentos;
--   drop table if exists public.empresas_autoregistro;
-- ============================================================
