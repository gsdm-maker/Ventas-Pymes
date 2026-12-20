-- ============================================================
-- Mi Socio Pyme · Pruebas: exportar datos y plazo de conservación (0035) — se REVIERTEN.
-- Uso: node scripts/sql-remoto.mjs supabase/pruebas/exportacion.sql
--      (antes de aplicar: --ensayo supabase/migrations/0035_exportacion_y_conservacion.sql supabase/pruebas/exportacion.sql)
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
-- Plan mensual bloqueado hace p_hace (null = vigente, vence en un mes)
create function pg_temp.bloquear(p_hace interval)
returns void language plpgsql as $$
declare v_vence timestamptz := coalesce(now() - p_hace - interval '5 days', now() + interval '1 month');
begin
  update public.empresas
     set plan = 'mensual', prueba_hasta = null, dias_gracia = 5,
         plan_inicio = v_vence - interval '1 month', plan_vence = v_vence
   where id = (select emp from zz_ctx);
end $$;
-- Un producto con stock, una venta con detalle y un movimiento (todo lo que apunta con RESTRICT)
create function pg_temp.datos()
returns void language plpgsql as $$
declare v_emp uuid := (select emp from zz_ctx); v_adm uuid := (select admin_id from zz_ctx);
        v_ub uuid; v_pr uuid; v_ve uuid;
begin
  insert into public.ubicaciones (empresa_id, nombre, tipo) values (v_emp, 'ZZ Tienda', 'tienda') returning id into v_ub;
  insert into public.productos (empresa_id, sku, nombre, precio_venta) values (v_emp, 'ZZ-1', 'ZZ Producto', 1990) returning id into v_pr;
  insert into public.stock (empresa_id, producto_id, ubicacion_id, disponible) values (v_emp, v_pr, v_ub, 7);
  insert into public.ventas (empresa_id, folio, ubicacion_id, usuario_id, neto, iva, total, medio_pago)
  values (v_emp, 'ZZ-V1', v_ub, v_adm, 1672, 318, 1990, 'efectivo') returning id into v_ve;
  insert into public.venta_items (venta_id, producto_id, descripcion, cantidad, precio_unitario, total_linea)
  values (v_ve, v_pr, 'ZZ Producto', 1, 1990, 1990);
  insert into public.movimientos (empresa_id, uuid_local, tipo, producto_id, ubicacion_origen_id, cantidad, usuario_id)
  values (v_emp, gen_random_uuid(), 'salida', v_pr, v_ub, 1, v_adm);
end $$;
-- El usuario tienda pasa a ser owner sin empresa (para purgar la empresa del admin)
create function pg_temp.owner_aparte()
returns void language sql as $$
  update public.profiles set es_owner = true, empresa_id = null where id = (select tienda_id from zz_ctx);
$$;

-- ---------------- Exportar: quién ----------------
select pg_temp.probar('el admin exporta sus productos (mismo total que la tabla)', '{{USUARIO_ADMIN}}', 'OK true',
  $q$ select (json_array_length(public.exportar_datos('productos'))
             = (select count(*) from public.productos where empresa_id = public.mi_empresa()))::text $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.datos() $p$);
select pg_temp.probar('la venta exportada trae nombres, no identificadores', '{{USUARIO_ADMIN}}', 'OK ZZ Tienda · 1990 · efectivo',
  $q$ select concat_ws(' · ', r->>'ubicacion', r->>'total', r->>'medio_pago')
        from json_array_elements(public.exportar_datos('ventas')) r where r->>'folio' = 'ZZ-V1' $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.datos() $p$);
select pg_temp.probar('el detalle de venta trae el SKU', '{{USUARIO_ADMIN}}', 'OK ZZ-1',
  $q$ select r->>'sku' from json_array_elements(public.exportar_datos('ventas_detalle')) r where r->>'folio' = 'ZZ-V1' $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.datos() $p$);
select pg_temp.probar('el stock trae ubicación y cantidad', '{{USUARIO_ADMIN}}', 'OK ZZ Tienda · 7',
  $q$ select concat_ws(' · ', r->>'ubicacion', r->>'disponible')
        from json_array_elements(public.exportar_datos('stock')) r where r->>'sku' = 'ZZ-1' $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.datos() $p$);
select pg_temp.probar('todos los conjuntos responden', '{{USUARIO_ADMIN}}', 'OK 10',
  $q$ select count(*)::text from unnest(array['productos','variantes','stock','ventas','ventas_detalle',
        'movimientos','devoluciones','proveedores','ubicaciones','categorias']) c
       where json_typeof(public.exportar_datos(c)) = 'array' $q$,
  $p$ select pg_temp.bloquear(null) $p$);
select pg_temp.probar('el puesto tienda no exporta', '{{USUARIO_TIENDA}}', 'ERROR 42501',
  $q$ select public.exportar_datos('productos')::text $q$,
  $p$ select pg_temp.bloquear(null) $p$);
select pg_temp.probar('el admin no exporta otra empresa', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.exportar_datos('productos', 0, gen_random_uuid())::text $q$,
  $p$ select pg_temp.bloquear(null) $p$);
select pg_temp.probar('conjunto desconocido se rechaza', '{{USUARIO_ADMIN}}', 'ERROR P0001: Conjunto de datos inválido',
  $q$ select public.exportar_datos('profiles')::text $q$,
  $p$ select pg_temp.bloquear(null) $p$);
select pg_temp.probar('anon no puede llamar a exportar_datos', 'directo', 'OK false',
  $q$ select has_function_privilege('anon', 'public.exportar_datos(text, integer, uuid)', 'execute')::text $q$);

-- ---------------- Exportar: plazo de 30 días ----------------
select pg_temp.probar('bloqueada hace 10 días: todavía exporta', '{{USUARIO_ADMIN}}', 'OK array',
  $q$ select json_typeof(public.exportar_datos('productos')) $q$,
  $p$ select pg_temp.bloquear(interval '10 days') $p$);
select pg_temp.probar('bloqueada hace 29 días: todavía exporta', '{{USUARIO_ADMIN}}', 'OK array',
  $q$ select json_typeof(public.exportar_datos('productos')) $q$,
  $p$ select pg_temp.bloquear(interval '29 days') $p$);
select pg_temp.probar('bloqueada hace 31 días: ya no exporta', '{{USUARIO_ADMIN}}', 'ERROR P0001: Terminó el plazo para descargar los datos',
  $q$ select public.exportar_datos('productos')::text $q$,
  $p$ select pg_temp.bloquear(interval '31 days') $p$);
select pg_temp.probar('prueba terminada hace 31 días: ya no exporta', '{{USUARIO_ADMIN}}', 'ERROR P0001: Terminó el plazo para descargar los datos',
  $q$ select public.exportar_datos('productos')::text $q$,
  $p$ update public.empresas set plan = 'prueba', plan_vence = null, prueba_hasta = now() - interval '31 days'
       where id = (select emp from zz_ctx) $p$);
select pg_temp.probar('el owner exporta aunque pasó el plazo', '{{USUARIO_ADMIN}}', 'OK array',
  $q$ select json_typeof(public.exportar_datos('productos', 0, (select emp from zz_ctx))) $q$,
  $p$ select pg_temp.bloquear(interval '200 days');
      update public.profiles set es_owner = true where id = (select admin_id from zz_ctx) $p$);

-- ---------------- Conservación: quién ----------------
select pg_temp.probar('el admin de empresa no lista empresas para borrar', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select count(*)::text from public.empresas_para_purgar() $q$);
select pg_temp.probar('el admin de empresa no llama a purgar_empresa', '{{USUARIO_ADMIN}}', 'ERROR 42501',
  $q$ select public.purgar_empresa(public.mi_empresa(), auth.uid(), 'x')::text $q$);
select pg_temp.probar('el admin de empresa no ve las purgas', '{{USUARIO_ADMIN}}', 'OK 0',
  $q$ select count(*)::text from public.purgas_empresa $q$,
  $p$ select pg_temp.bloquear(interval '13 months'); select pg_temp.owner_aparte();
      select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx))) $p$);
select pg_temp.probar('el owner ve la empresa bloqueada con sus fechas', '{{USUARIO_TIENDA}}', 'OK true',
  $q$ select (borrar_desde = bloqueada_desde + interval '12 months' and exportar_hasta = bloqueada_desde + interval '30 days')::text
        from public.empresas_para_purgar() where empresa_id = (select emp from zz_ctx) $q$,
  $p$ select pg_temp.bloquear(interval '40 days'); select pg_temp.owner_aparte() $p$);
select pg_temp.probar('una empresa vigente no aparece para borrar', '{{USUARIO_TIENDA}}', 'OK 0',
  $q$ select count(*)::text from public.empresas_para_purgar() where empresa_id = (select emp from zz_ctx) $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.owner_aparte() $p$);

-- ---------------- Conservación: reglas del borrado ----------------
select pg_temp.probar('un actor que no es owner no borra', 'directo', 'ERROR P0001: Solo el administrador general',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select admin_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx)))::text $q$,
  $p$ select pg_temp.bloquear(interval '13 months') $p$);
select pg_temp.probar('antes de 12 meses no se borra', 'directo', 'ERROR P0001: Los datos se conservan 12 meses',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx)))::text $q$,
  $p$ select pg_temp.bloquear(interval '11 months'); select pg_temp.owner_aparte() $p$);
select pg_temp.probar('una empresa vigente no se borra', 'directo', 'ERROR P0001: Los datos se conservan 12 meses',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx)))::text $q$,
  $p$ select pg_temp.bloquear(null); select pg_temp.owner_aparte() $p$);
select pg_temp.probar('sin el nombre exacto no se borra', 'directo', 'ERROR P0001: Escribe el nombre exacto',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx), 'otra')::text $q$,
  $p$ select pg_temp.bloquear(interval '13 months'); select pg_temp.owner_aparte() $p$);
select pg_temp.probar('la empresa del owner no se borra', 'directo', 'ERROR P0001: No se puede borrar la empresa del administrador general',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select admin_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx)))::text $q$,
  $p$ select pg_temp.bloquear(interval '13 months');
      update public.profiles set es_owner = true where id = (select admin_id from zz_ctx) $p$);
-- El borrado va en la preparación: en la misma sentencia, los conteos verían los datos de antes
select pg_temp.probar('a los 13 meses borra datos, conserva la empresa y devuelve los usuarios', 'directo', 'OK 0 · 0 · 0 · 0 · 1 · 1 · t',
  $q$ select concat_ws(' · ',
        (select count(*) from public.productos where empresa_id = (select emp from zz_ctx)),
        (select count(*) from public.ventas where empresa_id = (select emp from zz_ctx)),
        (select count(*) from public.movimientos where empresa_id = (select emp from zz_ctx)),
        (select count(*) from public.ubicaciones where empresa_id = (select emp from zz_ctx)),
        (select count(*) from public.empresas where id = (select emp from zz_ctx)),
        (select count(*) from public.purgas_empresa where empresa_id = (select emp from zz_ctx)),
        (select (r -> 'usuarios') ? (select admin_id::text from zz_ctx) from zz_purga)) $q$,
  $p$ select pg_temp.bloquear(interval '13 months'); select pg_temp.datos(); select pg_temp.owner_aparte();
      create temp table zz_purga as select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx))) as r $p$);
select pg_temp.probar('no se borra dos veces', 'directo', 'ERROR P0001: Los datos de esta empresa ya fueron eliminados',
  $q$ select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx)))::text $q$,
  $p$ select pg_temp.bloquear(interval '13 months'); select pg_temp.owner_aparte();
      select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx))) $p$);
select pg_temp.probar('tras borrar, ni el owner exporta', '{{USUARIO_TIENDA}}', 'ERROR P0001: Los datos de esta empresa ya fueron eliminados',
  $q$ select public.exportar_datos('productos', 0, (select emp from zz_ctx))::text $q$,
  $p$ select pg_temp.bloquear(interval '13 months'); select pg_temp.owner_aparte();
      select public.purgar_empresa((select emp from zz_ctx), (select tienda_id from zz_ctx),
        (select nombre from public.empresas where id = (select emp from zz_ctx))) $p$);

-- Resultado (aborta la transacción: nada queda guardado)
do $$ begin
  raise exception 'RESULTADOS %', (select json_agg(json_build_object('caso', caso, 'esperado', esperado, 'obtenido', obtenido) order by n) from zz_resultados);
end $$;
