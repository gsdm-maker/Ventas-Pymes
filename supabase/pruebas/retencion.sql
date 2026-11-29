-- ============================================================
-- Mi Socio Pyme · Pruebas: retención al cancelar y reactivación (0034) — se REVIERTEN.
-- Uso: node scripts/sql-remoto.mjs supabase/pruebas/retencion.sql
--      (antes de aplicar: --ensayo supabase/migrations/0034_retencion_suscripcion.sql supabase/pruebas/retencion.sql)
-- Usuarios: {{USUARIO_TIENDA}} (puesto tienda) · {{USUARIO_ADMIN}} (admin de empresa)
-- 'directo' = conexión directa (como la Edge Function con service_role).
-- Cada caso corre en su propia subtransacción: lo que prepara se deshace al terminar.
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
select p.empresa_id as emp, p.id as admin_id,
       (select t.id from public.profiles t where t.email = '{{USUARIO_TIENDA}}') as tienda_id
  from public.profiles p where p.email = '{{USUARIO_ADMIN}}';
grant select on zz_ctx to authenticated;

-- ---------------- Atajos ----------------
-- Suscripción Socio Pro mensual con un cobro pagado (nivel m aplicado). p_cancela = cancelación programada.
create function pg_temp.activa(p_nivel text default 'm', p_periodo text default 'mensual', p_cancela boolean default false)
returns void language plpgsql as $$
begin
  update public.empresas
     set plan = 'mensual', prueba_hasta = null, plan_inicio = '2029-12-10 12:00+00', plan_vence = '2030-01-10 12:00+00'
   where id = (select emp from zz_ctx);
  perform public.aplicar_nivel((select emp from zz_ctx), 's');
  delete from public.bajas_flow where empresa_id = (select emp from zz_ctx);
  perform public.flow_preparar_suscripcion((select emp from zz_ctx), (select admin_id from zz_ctx), p_nivel, p_periodo);
  perform public.flow_guardar_cliente((select emp from zz_ctx), 'cus_zz');
  perform public.flow_activar_suscripcion('cus_zz', 'sub_zz', 'Visa', '1234', '2030-02-01 12:00+00');
  perform public.flow_registrar_cobro('sub_zz', 990001, 20000, '2030-01-01 12:00+00', '2030-02-01 12:00+00', 'pagado', 1, null, 990001);
  if p_cancela then perform public.flow_sincronizar_suscripcion('sub_zz', 'activa', null, true); end if;
end $$;
-- suscripción · cancela · plan que cobra · siguiente · nivel de la empresa
create function pg_temp.foto() returns text language sql as $$
  select concat_ws(' · ', s.flow_subscription_id, s.cancela_al_vencer, s.flow_plan_id,
                   coalesce(s.plan_siguiente, '-'), e.nivel)
    from public.suscripciones_flow s join public.empresas e on e.id = s.empresa_id
   where s.empresa_id = (select emp from zz_ctx) $$;

-- ---------------- Quién ve y quién escribe ----------------
select pg_temp.probar('el admin de la empresa ve sus motivos de baja', '{{USUARIO_ADMIN}}', 'OK 1',
  $q$ select count(*)::text from public.bajas_flow $q$,
  $p$ select pg_temp.activa();
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'cancelo') $p$);
select pg_temp.probar('el puesto tienda no ve los motivos de baja', '{{USUARIO_TIENDA}}', 'OK 0',
  $q$ select count(*)::text from public.bajas_flow $q$,
  $p$ select pg_temp.activa();
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'cancelo') $p$);
select pg_temp.probar('el admin no se marca la oferta como usada a mano', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ with i as (insert into public.bajas_flow (empresa_id, motivo, resultado) values ((select emp from zz_ctx), 'precio', 'cancelo') returning 1)
      select count(*)::text from i $q$);
select pg_temp.probar('el admin no borra su oferta usada', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ with d as (delete from public.bajas_flow returning 1) select count(*)::text from d $q$);
select pg_temp.probar('el admin no llama a flow_registrar_baja', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.flow_registrar_baja(public.mi_empresa(), auth.uid(), 'precio', null, 'acepto_oferta')::text $q$);
select pg_temp.probar('el admin no llama a flow_preparar_reactivacion', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.flow_preparar_reactivacion(public.mi_empresa(), auth.uid(), 'm', 'mensual')::text $q$);
select pg_temp.probar('el admin no llama a flow_confirmar_reactivacion', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.flow_confirmar_reactivacion(public.mi_empresa(), 'sub_zz', 'sub_x', 'm', 'mensual', 'msp-m-mensual-20000', now())::text $q$);

-- ---------------- Motivo y oferta ----------------
select pg_temp.probar('cancelar sin motivo se rechaza', 'directo', 'ERROR P0001: Cuéntanos por qué quieres cancelar',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), null, null, 'cancelo')::text $q$,
  $p$ select pg_temp.activa() $p$);
select pg_temp.probar('motivo «otro» exige el detalle', 'directo', 'ERROR P0001: Cuéntanos brevemente el motivo',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'otro', '  ', 'cancelo')::text $q$,
  $p$ select pg_temp.activa() $p$);
select pg_temp.probar('el puesto tienda no puede cancelar', 'directo', 'ERROR P0001: Solo el administrador de la empresa puede gestionar la suscripción',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select tienda_id from zz_ctx), 'precio', null, 'cancelo')::text $q$,
  $p$ select pg_temp.activa() $p$);
select pg_temp.probar('aceptar la oferta devuelve la suscripción de Flow', 'directo', 'OK sub_zz',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', 'caro', 'acepto_oferta') ->> 'flow_subscription_id' $q$,
  $p$ select pg_temp.activa() $p$);
select pg_temp.probar('la oferta se acepta una sola vez', 'directo', 'ERROR P0001: Tu empresa ya usó esta oferta',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'no_uso', null, 'acepto_oferta')::text $q$,
  $p$ select pg_temp.activa();
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'acepto_oferta') $p$);
select pg_temp.probar('ni con una inserción directa se repite la oferta', 'directo', 'ERROR 23505',
  $q$ with i as (insert into public.bajas_flow (empresa_id, motivo, resultado) values ((select emp from zz_ctx), 'precio', 'acepto_oferta') returning 1)
      select count(*)::text from i $q$,
  $p$ select pg_temp.activa();
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'acepto_oferta') $p$);
select pg_temp.probar('tras usar la oferta igual puede cancelar', 'directo', 'OK 2',
  $q$ select count(*)::text from public.bajas_flow where empresa_id = (select emp from zz_ctx) $q$,
  $p$ select pg_temp.activa();
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'acepto_oferta');
      select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'cancelo') $p$);
select pg_temp.probar('el plan anual no recibe la oferta', 'directo', 'ERROR P0001: La oferta es solo para el plan mensual',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'acepto_oferta')::text $q$,
  $p$ select pg_temp.activa('l', 'anual') $p$);
select pg_temp.probar('con la cancelación ya programada no se registra otra', 'directo', 'ERROR P0001: La suscripción ya está cancelada',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'cancelo')::text $q$,
  $p$ select pg_temp.activa(p_cancela => true) $p$);
select pg_temp.probar('sin suscripción no hay nada que cancelar', 'directo', 'ERROR P0001: No hay una suscripción para cancelar',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'precio', null, 'cancelo')::text $q$,
  $p$ delete from public.suscripciones_flow where empresa_id = (select emp from zz_ctx) $p$);

-- ---------------- Reactivar ----------------
select pg_temp.probar('preparar la reactivación con el mismo plan', 'directo', 'OK msp-m-mensual-20000,cus_zz,sub_zz',
  $q$ select concat_ws(',', r ->> 'flow_plan_id', r ->> 'flow_customer_id', r ->> 'flow_subscription_id')
        from (select public.flow_preparar_reactivacion((select emp from zz_ctx), (select admin_id from zz_ctx), 'm', 'mensual') r) x $q$,
  $p$ select pg_temp.activa(p_cancela => true) $p$);
select pg_temp.probar('sin cancelación programada no se reactiva', 'directo', 'ERROR P0001: Tu suscripción no está cancelada',
  $q$ select public.flow_preparar_reactivacion((select emp from zz_ctx), (select admin_id from zz_ctx), 'm', 'mensual')::text $q$,
  $p$ select pg_temp.activa() $p$);
select pg_temp.probar('el puesto tienda no reactiva', 'directo', 'ERROR P0001: Solo el administrador de la empresa puede gestionar la suscripción',
  $q$ select public.flow_preparar_reactivacion((select emp from zz_ctx), (select tienda_id from zz_ctx), 'm', 'mensual')::text $q$,
  $p$ select pg_temp.activa(p_cancela => true) $p$);
select pg_temp.probar('reactivar anual con Socio Pro se rechaza', 'directo', 'ERROR P0001: El plan anual es solo Socio Pro Max',
  $q$ select public.flow_preparar_reactivacion((select emp from zz_ctx), (select admin_id from zz_ctx), 'm', 'anual')::text $q$,
  $p$ select pg_temp.activa(p_cancela => true) $p$);
select pg_temp.probar('reactivar con el mismo plan sigue la suscripción nueva', 'directo', 'OK sub_nueva · f · msp-m-mensual-20000 · - · m',
  $q$ select pg_temp.foto() $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 'm', 'mensual', 'msp-m-mensual-20000', '2030-02-01 12:00+00') $p$);
select pg_temp.probar('reactivar subiendo a Pro Max rige al tiro', 'directo', 'OK sub_nueva · f · msp-m-mensual-20000 · msp-l-mensual-30000 · l',
  $q$ select pg_temp.foto() $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 'l', 'mensual', 'msp-l-mensual-30000', '2030-02-01 12:00+00') $p$);
select pg_temp.probar('reactivar bajando a Socio espera el primer cobro', 'directo', 'OK sub_nueva · f · msp-m-mensual-20000 · msp-s-mensual-10000 · m',
  $q$ select pg_temp.foto() $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 's', 'mensual', 'msp-s-mensual-10000', '2030-02-01 12:00+00') $p$);
select pg_temp.probar('el primer cobro de la nueva aplica la bajada', 'directo', 'OK sub_nueva · f · msp-s-mensual-10000 · - · s',
  $q$ select pg_temp.foto() $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 's', 'mensual', 'msp-s-mensual-10000', '2030-02-01 12:00+00');
      select public.flow_registrar_cobro('sub_nueva', 990002, 10000, '2030-02-01 12:00+00', '2030-03-01 12:00+00', 'pagado', 1, null, 990002) $p$);
select pg_temp.probar('una reactivación paralela no pisa la otra', 'directo', 'ERROR P0001: La suscripción cambió mientras se reactivaba',
  $q$ select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_otra_vez', 'm', 'mensual', 'msp-m-mensual-20000', '2030-02-01 12:00+00')::text $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 'm', 'mensual', 'msp-m-mensual-20000', '2030-02-01 12:00+00') $p$);
select pg_temp.probar('plan de Flow que no corresponde se rechaza', 'directo', 'ERROR P0001: Identificador de plan inválido',
  $q$ select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 'm', 'mensual', 'msp-l-mensual-30000', '2030-02-01 12:00+00')::text $q$,
  $p$ select pg_temp.activa(p_cancela => true) $p$);
select pg_temp.probar('reactivada se puede volver a cancelar', 'directo', 'OK sub_nueva',
  $q$ select public.flow_registrar_baja((select emp from zz_ctx), (select admin_id from zz_ctx), 'temporal', null, 'cancelo') ->> 'flow_subscription_id' $q$,
  $p$ select pg_temp.activa(p_cancela => true);
      select public.flow_confirmar_reactivacion((select emp from zz_ctx), 'sub_zz', 'sub_nueva', 'm', 'mensual', 'msp-m-mensual-20000', '2030-02-01 12:00+00') $p$);

-- Resultado (aborta la transacción: nada queda guardado)
do $$ begin
  raise exception 'RESULTADOS %', (select json_agg(json_build_object('caso', caso, 'esperado', esperado, 'obtenido', obtenido) order by n) from zz_resultados);
end $$;
