-- ============================================================
-- Mi Socio Pyme · Pruebas: registro autónomo (0032) — se REVIERTEN.
-- Uso: node scripts/sql-remoto.mjs supabase/pruebas/autoregistro.sql
--      (antes de aplicar: --antes supabase/migrations/0032_autoregistro.sql supabase/pruebas/autoregistro.sql)
-- Usuarios: {{USUARIO_TIENDA}} (puesto tienda) · {{USUARIO_ADMIN}} (admin de empresa)
-- 'directo' = conexión directa (como la función `registro` con service_role).
-- ============================================================
create temp table zz_resultados (n serial, caso text, esperado text, obtenido text);

create function pg_temp.probar(p_caso text, p_usuario text, p_esperado text, p_sql text, p_prep text default null)
returns void language plpgsql as $$
declare v text; v_uid uuid;
begin
  begin
    if p_prep is not null then execute p_prep; end if;
    if p_usuario <> 'directo' then
      select id into v_uid from public.profiles where email = p_usuario;
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
    end if;
    execute p_sql into v;
    raise exception using errcode = 'ZZ999', message = 'OK ' || coalesce(v, '-');
  exception when others then
    v := case when sqlstate = 'ZZ999' then sqlerrm else 'ERROR ' || sqlstate || ': ' || sqlerrm end;
  end;
  insert into zz_resultados (caso, esperado, obtenido) values (p_caso, p_esperado, v);
end $$;

create temp table zz_ctx as
select p.empresa_id as emp, p.id as admin_id from public.profiles p where p.email = '{{USUARIO_ADMIN}}';
grant select on zz_ctx to authenticated;

-- ---------------- Tope de intentos ----------------
select pg_temp.probar('3 intentos por IP se permiten', 'directo', 'OK true',
  $q$ select (public.registro_permitido('ip-zz', 'e1') and public.registro_permitido('ip-zz', 'e2')
              and public.registro_permitido('ip-zz', 'e3'))::text $q$);
select pg_temp.probar('el 4.º intento de la misma IP se rechaza', 'directo', 'OK false',
  $q$ select public.registro_permitido('ip-zz', 'e4')::text $q$,
  $p$ select public.registro_permitido('ip-zz', 'e' || g) from generate_series(1, 3) g $p$);
select pg_temp.probar('el 3.er intento del mismo correo se rechaza (otras IP)', 'directo', 'OK false',
  $q$ select public.registro_permitido('ip-c', 'mismo')::text $q$,
  $p$ select public.registro_permitido('ip-a', 'mismo'), public.registro_permitido('ip-b', 'mismo') $p$);
select pg_temp.probar('intentos de hace más de 24 h no cuentan', 'directo', 'OK true',
  $q$ select public.registro_permitido('ip-viejo', 'ev')::text $q$,
  $p$ insert into public.registro_intentos (ip_huella, email_huella, created_at)
      select 'ip-viejo', 'x' || g, now() - interval '25 hours' from generate_series(1, 5) g $p$);
select pg_temp.probar('huella vacía se rechaza', 'directo', 'ERROR P0001: Faltan huellas',
  $q$ select public.registro_permitido('', 'e')::text $q$);

-- ---------------- Accesos ----------------
select pg_temp.probar('admin de empresa no puede llamar registro_permitido', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.registro_permitido('ip-x', 'e')::text $q$);
select pg_temp.probar('admin de empresa no lee registro_intentos', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select count(*)::text from public.registro_intentos $q$);
select pg_temp.probar('admin de empresa no ve contactos autorregistrados', '{{USUARIO_ADMIN}}', 'OK 0',
  $q$ select count(*)::text from public.empresas_autoregistro $q$,
  $p$ insert into public.empresas_autoregistro (empresa_id, contacto_nombre) select emp, 'Contacto ZZ' from zz_ctx $p$);
select pg_temp.probar('admin de empresa no puede quitarse la marca', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ delete from public.empresas_autoregistro returning 'x' $q$,
  $p$ insert into public.empresas_autoregistro (empresa_id, contacto_nombre) select emp, 'Contacto ZZ' from zz_ctx $p$);
select pg_temp.probar('admin de empresa no puede marcarse', '{{USUARIO_TIENDA}}', 'ERROR 42501',
  $q$ insert into public.empresas_autoregistro (empresa_id, contacto_nombre)
      select emp, 'X' from zz_ctx returning 'x' $q$);

-- ---------------- Tope del asistente en la prueba ----------------
select pg_temp.probar('prueba autorregistrada: tope de empresa = básico', 'directo',
  'OK ' || (select mensajes_dia_empresa from public.planes_ia where plan = 'basico'),
  $q$ select (public._estado_ia((select admin_id from zz_ctx)) ->> 'tope_empresa') $q$,
  $p$ update public.empresas set plan = 'prueba', prueba_hasta = now() + interval '10 days', plan_ia = 'pro'
        where id = (select emp from zz_ctx);
      insert into public.empresas_autoregistro (empresa_id, contacto_nombre) select emp, 'Contacto ZZ' from zz_ctx $p$);
select pg_temp.probar('prueba creada por el dueño: tope de su plan', 'directo',
  'OK ' || (select mensajes_dia_empresa from public.planes_ia where plan = 'pro'),
  $q$ select (public._estado_ia((select admin_id from zz_ctx)) ->> 'tope_empresa') $q$,
  $p$ update public.empresas set plan = 'prueba', prueba_hasta = now() + interval '10 days', plan_ia = 'pro'
        where id = (select emp from zz_ctx);
      delete from public.empresas_autoregistro where empresa_id = (select emp from zz_ctx) $p$);
select pg_temp.probar('autorregistrada que ya pagó: tope de su plan', 'directo',
  'OK ' || (select mensajes_dia_empresa from public.planes_ia where plan = 'pro'),
  $q$ select (public._estado_ia((select admin_id from zz_ctx)) ->> 'tope_empresa') $q$,
  $p$ update public.empresas set plan = 'dueno', plan_ia = 'pro' where id = (select emp from zz_ctx);
      insert into public.empresas_autoregistro (empresa_id, contacto_nombre) select emp, 'Contacto ZZ' from zz_ctx $p$);

-- Resultado (aborta la transacción: nada queda guardado)
do $$ begin
  raise exception 'RESULTADOS %', (select json_agg(json_build_object('caso', caso, 'esperado', esperado, 'obtenido', obtenido) order by n) from zz_resultados);
end $$;
