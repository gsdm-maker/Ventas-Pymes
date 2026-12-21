# Bitácora de decisiones — Mi Socio Pyme

Solo decisiones, motivos y trampas que git no explica. Se agrega al final; no se reescribe.
**No leer completa**: buscar por etiqueta (`#offline`) o fecha. Lo último realizado está en `ESTADO.md`.
Registro detallado hasta el 31-10-2026 (qué se hizo y cómo se verificó): `docs/BITACORA-historica.md`.

## 2026-10-18 | #alcance #producto | Alcance cerrado con el cliente
Decisión: inventario + ventas (POS) sin pasarela de pago; solo voucher interno, sin boleta ni factura. Sin vencimientos ni lotes. Sin catálogo público.
Motivo: acordado con el cliente; el medio de pago y su referencia se guardan como dato (referencia obligatoria salvo efectivo).
Nota: CLP sin decimales, IVA 19 % incluido con desglose.

## 2026-10-18 | #auth #onboarding #roles | Sin auto-registro y dos niveles de administrador
Decisión: el Admin general (plataforma) crea las cuentas y asigna la prueba; el Admin de empresa crea usuarios, claves y permisos dentro de su empresa.
Motivo: control comercial del alta de clientes.
Trampa: un admin de empresa no puede modificarse a sí mismo ni a otro admin de su empresa; eso lo hace el Admin general (desde 0010).

## 2026-10-18 | #ubicaciones #rls | «Sin filas en ubicacion_acceso» significa «todas»
Decisión: un usuario sin filas ve todas las ubicaciones de su empresa; con filas, solo esas.
Trampa: la política de `ubicaciones` no aplicaba `ubicacion_acceso` (un usuario de tienda veía la bodega): corregido en 0009. Al editar accesos, primero agregar y después quitar, para no pasar nunca por «sin filas = todas». Un usuario restringido no debe poder borrar sus propias filas.

## 2026-10-18 | #seguridad #rls #rpc | Revisión de seguridad (migración 0010)
Decisión: toda regla se valida en la base; módulos, capacidades y prueba vencida ya no dependen del front.
Trampa: `registrar_venta` usaba el precio enviado por el cliente (se podía vender a $1): el precio se toma siempre de la base. `anon` podía ejecutar una función `security definer`. Un usuario podía cambiar su propio `puesto` y `permissions`. En transferencias se podía recibir más de lo enviado.
Verificación: `npm run test:seguridad`.

## 2026-10-18 | #offline #pos | Qué funciona sin conexión
Decisión: solo POS y ventas (más salida rápida en retail). Ingreso, transferencias, devoluciones y configuración requieren conexión.
Motivo: son las operaciones que no pueden detenerse en caja.
Decisión: una venta encolada se registra aunque el stock ya no alcance (el cliente ya pagó): el stock queda en 0, se marca `sin_stock` y el Dashboard avisa.
Trampa: sin red no esperar a `getSession` de Supabase (reintenta renovar el token y la app queda en «Cargando…»): usar la sesión guardada. Ventas con `uuid_local` para que un reintento no duplique. Se eliminó la caché genérica de la API en el service worker porque podía mostrar datos de otro usuario en un equipo compartido. La cola es por usuario.

## 2026-10-18 | #stock #restaurante | Cada producto decide si controla stock
Decisión: `controla_stock` es por producto; `tipo_negocio` solo define el valor por defecto de los productos nuevos.
Motivo: un restaurante mezcla bebidas con inventario y platos sin inventario.
Nota: los productos sin inventario no generan movimientos ni aparecen en Inventario, Ingreso, Bodega ni Reposición, pero sí en reportes.

## 2026-10-18 | #variantes | Tallas y colores opcionales por empresa
Decisión: apagado por defecto. Las variantes se desactivan, nunca se borran.
Trampa: no se puede apagar la opción con variantes activas ni desactivar una variante con stock (evita mercadería invisible). El stock antiguo sin talla puede salir hasta agotarse, pero no se le agrega más.

## 2026-10-18 | #devoluciones | Devolver o anular no borra nada
Decisión: genera un comprobante DEV enlazado; el stock vuelve con un movimiento de entrada; el reembolso se prorratea con el descuento de la venta. Requiere conexión y permiso propio (por defecto solo administradores).
Motivo: trazabilidad; el reporte descuenta lo devuelto y excluye las anuladas.

## 2026-10-18 | #reposicion | Cómo se calcula la reposición
Decisión: aviso solo dentro de la app (sin push ni correo); reposición por tienda desde bodega y, si no alcanza, sugiere comprar. El cálculo vive en la base (`proyeccion_reposicion`).
Motivo: venta esperada = promedio de ese día de la semana en las últimas N semanas, con más peso a las recientes (0,85^semana); más % de seguridad, menos disponible y tránsito.
Verificación: `npm run test:reposicion`.

## 2026-10-18 | #reportes | Los reportes se calculan en la base
Decisión: `reporte_ventas()` en la base.
Motivo: antes se sumaban solo las últimas 200 ventas en el navegador.
Nota: la historia simulada crea ventas completas, para que reportes y proyección usen los mismos datos. CSV con separador «;» y BOM para Excel en español.

## 2026-10-18 | #productos #precio | Precio por margen y código de barras
Decisión: precio = costo ÷ (1 − margen) × 1,19, redondeado a $10; el margen se muestra sobre neto. SKU automático si se deja vacío. EAN-13 interno con prefijo 2, único por empresa en la base.
Decisión: Productos es el mantenedor del catálogo; el stock y su historial viven en Inventario.

## 2026-10-18 | #diseno #ui | Identidad y lo que se descartó
Decisión: terracota/beige (se descartó petróleo). Acentos índigo y violeta retirados; quedan terracota y azul.
Motivo: índigo/violeta daban una estética genérica «de IA».
Descartado a propósito: paleta monocroma y botón negro (choca con la identidad), animaciones de scroll (estorban en el POS). Confirmaciones con modal propio, sin `window.confirm`.

## 2026-10-18 | #repo #despliegue | Repositorio público con despliegue automático
Decisión: el repo `origin` es público y cada push a `main` publica en Netlify.
Trampa: nunca subir correos reales, el id del proyecto Supabase ni `Datakeys.md`. Orden de despliegue: db push → functions deploy → git push.

## 2026-10-24 | #permisos #modulos | Quién habilita qué
Decisión: el Admin general define rubro y módulos de cada empresa; el Admin de empresa da accesos por usuario solo dentro de esos módulos.
Trampa: antes, marcar un módulo extra a un usuario no tenía efecto real. Detalle en `PLAN_MEJORAS.md` sección A.
Verificación: `npm run test:permisos`.

## 2026-10-25 | #restaurante #cocina | Las comandas avanzan de a un paso
Decisión: pendiente ⇄ preparando ⇄ lista ⇄ entregada, un paso por vez (0024).
Motivo: antes se aceptaba cualquier salto de estado.

## 2026-10-25 | #arquitectura | Capa de datos por tema
Decisión: ninguna pantalla llama a Supabase directo; todo pasa por `src/core/data/`. Reglas puras en `src/lib/`.

## 2026-10-31 | #camara #csp | El escáner necesita permiso de cámara en las cabeceras
Trampa: `Permissions-Policy` bloqueaba la cámara; debe ser `camera=(self)` en `netlify.toml`. Requiere https.

## 2026-11-14 | #planes #comercial | Niveles de plan
Decisión: Socio · Socio Pro · Socio Pro Max; anual = Socio Pro Max; prueba de 15 días en Socio Pro; licencia Dueño por cotización.
Detalle: `PLAN_MEJORAS.md` secciones G0–G7.

## 2026-11-15 | #planes #alcance | Cobro de la suscripción del sistema con Flow
Decisión: la suscripción de Mi Socio Pyme se cobra con Flow (cliente + tarjeta registrada + plan + suscripción). La base solo registra lo que Flow confirma: el plan se activa o extiende con un cobro pagado, hasta el fin del período que informa Flow, y nunca se acorta. «A medida» y «dueño» siguen manuales.
Motivo: Flow guarda la tarjeta en su página y trae reintentos y morosidad; Mercado Pago exigía tokenizar la tarjeta en nuestro sitio para planes y su comisión no se pudo confirmar. La entrada de 2026-10-18 «sin pasarela» habla del POS del cliente, no de esto.
Precio: un cambio de precio rige para todas las suscripciones (decisión del dueño). Flow no deja editar el monto de un plan con suscriptores: se crea el plan nuevo (id con el precio) y cada suscripción vigente se mueve con `subscription/changePlan`.
Trampa: Flow avisa solo con un `token` sin firma (hay que consultar el estado con la clave) y no documenta qué envía el `urlCallback` del plan; por eso el importe es único en `cobros_flow` y hace falta una sincronización diaria de respaldo.

## 2026-11-15 | #suscripcion #flow #seguridad | Cobro automático con Flow: la verdad viene de Flow
Decisión: la Edge Function nunca registra un pago por lo que llega en un aviso o retorno; consulta a Flow con la clave del comercio y recién ahí llama a las funciones `flow_*` (solo `service_role`). Contratar no da acceso: el plan se activa o extiende solo con un importe pagado.
Motivo: `verify_jwt = false` es obligatorio porque Flow no manda sesión, y el aviso de cobro es público y sin documentar; confiar en su contenido permitiría activar planes sin pagar.
Trampa: Flow no deja editar el monto de un plan con suscriptores; el id del plan lleva el precio (`msp-m-mensual-20000`) y un precio nuevo crea otro plan y mueve las suscripciones con `changePlan`. `APP_URL` debe ser el origen de la app (CORS y retorno): para probar en local hay que ponerlo en `http://localhost:5173` y devolverlo después.

## 2026-11-22 | #vps #migracion #arquitectura | Salir de Supabase hacia un VPS con una base por proyecto
Decisión: llevar los proyectos a un VPS con un Postgres y una base separada por proyecto (PostgREST + login propio + almacenamiento), no a un Supabase autoalojado por proyecto.
Motivo: el plan gratis de Supabase permite 2 proyectos activos y hay 4 (luego 6); pesa más el costo y la escalabilidad que el tiempo. Un stack Supabase completo por proyecto no cabe en ~6 GB de RAM libres; PostgREST + login liviano sí.
Trampa: el VPS ya tenía un ambiente de Mi Socio Pyme y un stack Supabase detenido; auditar antes de rehacer. Cambiar de modelo a mitad de conversación obliga a releer todo el historial: cerrar la tarea y `/clear` antes de `/model`.

## 2026-11-22 | #vps #migracion #arquitectura #seguridad | Plantilla VPS: GoTrue + storage-api y roles compartidos con login por proyecto
Decisión: retirar el API Deno del VPS y usar GoTrue y storage-api de Supabase por proyecto; funciones en Deno (no Node); Realtime después. Roles sin login con nombres de Supabase compartidos en el cluster y roles con login `<p>_authenticator/_auth/_storage` con CONNECT solo a su base, más pg_hba por base y secreto JWT propio.
Motivo: GoTrue lee el `auth.users` de un dump de Supabase tal cual (nadie cambia su clave) y cubre refresh, recuperación y admin; los nombres compartidos evitan reescribir 30 migraciones. Las migraciones corren con `SET ROLE <p>_owner` para que las SECURITY DEFINER no sean del superusuario.
Trampa: los roles de Postgres son de todo el cluster: nunca `ALTER ROLE` global ni CONNECT a los compartidos. El ambiente del VPS tenía `auth.role()` con 'authenticated' por defecto y `auth.uid()` con respaldo en `app.user_id`: cambia la semántica de `proteger_*` respecto a Supabase.

## 2026-11-22 | #vps #migracion #seguridad | Suites del VPS con datos ficticios, no con copia de producción
Decisión: correr las 15 suites en `msp_prueba` con dos empresas y usuarios ficticios (`@prueba.invalid`), más una prueba propia de aislamiento entre empresas.
Motivo: copiar producción antes de la fase 6 traería datos personales al VPS sin necesidad.
Trampa: las suites suponen la demo con tallas con stock (`ROP-*`), `usa_variantes` encendido y al menos una venta; sin eso fallan o pasan sin probar nada. Sus valores «esperado» a veces son descriptivos: no compararlos como texto exacto.

## 2026-11-22 | #vps #migracion #seguridad | Servicios por proyecto: CORS y límites en nginx, admin de GoTrue cerrado
Decisión: nginx es el único que responde CORS, sobrescribe la IP real y bloquea `/auth/v1/admin` desde fuera; el servicio de funciones usará la API admin por loopback.
Motivo: los servicios reflejan orígenes por su cuenta y un encabezado enviado por el cliente permitiría esquivar el límite de intentos.
Trampa: GoTrue da 500 si un usuario insertado por SQL tiene columnas de token en NULL (deben ser ''). En nginx, `add_header` no se admite dentro de un `if` a nivel `server`: usar `map`.

## 2026-11-22 | #vps #migracion | El enlace de recuperación es de un solo uso
Decisión: validar el enlace mirando el log de `/verify` y con `generate_link` sobre un usuario ficticio, sin enviar más correos.
Motivo: `otp_expired` apareció en una apertura posterior, cuando el token ya se había canjeado; no era falla de configuración.
Trampa: un segundo clic, o un escáner de correo que abra el enlace antes, produce `otp_expired`. Si los clientes lo reportan en producción, considerar una página intermedia con botón.

## 2026-11-22 | #vps #migracion #seguridad #flow | Funciones en Deno sin tocar su código
Decisión: un contenedor Deno por proyecto carga las 3 funciones tal como están en producción. `SUPABASE_URL` es la URL pública y un `fetch` envuelto desvía `/rest/v1` y `/auth/v1` a loopback; cualquier otra ruta pública falla cerrada.
Motivo: portarlas a Node (lo que decía el plan) habría dejado dos versiones de código que cobra y administra cuentas. La URL pública además es la que Flow necesita como callback.
Trampa: nginx bloquea `/auth/v1/admin` desde afuera, así que las funciones no pueden llamar a GoTrue por la URL pública. Los planes ya creados en Flow mantienen su `urlCallback` antiguo.

## 2026-11-22 | #vps #migracion #corte #offline | Congelar Supabase con triggers, no con solo lectura
Decisión: durante el corte, las escrituras de `public` se bloquean con triggers que responden `55006` (HTTP 500).
Motivo: `default_transaction_read_only` se descartó porque PostgREST abre sus RPC en modo escritura y la venta entró con 200 en el ensayo.
Trampa: con `P0001`, `42501`, `22*` o `23*` la cola offline marca la venta como rechazada para siempre. El error debe ser 5xx para que se reintente.
Trampa: el dump hecho con Supabase congelado trae los triggers de bloqueo; filtrarlos del TOC al restaurar. No cubren `auth` ni `storage`: comparar ambos después del dump.

## 2026-11-22 | #vps #migracion #corte #offline | Cierre de sesión en el corte: se acepta
Decisión: no fijar `auth.storageKey`; todos los usuarios volverán a iniciar sesión tras el cambio de URL. Los datos actuales son de prueba.
Motivo: la clave de sesión de Supabase en localStorage deriva del host de la API; fijarla no conservaría sesiones porque los tokens los emite otro servidor.
Trampa: la cola offline sobrevive al cambio de URL (mismo `user_id`) y se sube al volver a entrar. Con clientes reales, avisar antes del corte. Sin verificar: si el VPS acepta tokens del backend anterior (secret JWT).

## 2026-11-22 | #vps #migracion #correo | Probar el correo real en msp_prueba exige crear un usuario
Decisión: la prueba se hizo creando un usuario temporal con la API admin de GoTrue, pidiendo `/recover` y borrándolo después; el correo llegó en español.
Motivo: `msp_prueba` es copia de producción con SMTP real, y pedir recuperación a un usuario existente habría escrito a un cliente real.
Trampa: `/recover` con un correo inexistente responde 200 en ~7 ms sin enviar nada (no revela si existe); con usuario real tarda ~1,5 s. Los logs no distinguen el caso, solo el tiempo.

## 2026-11-22 | #vps #cors #e2e | Login del navegador contra el VPS fallaba por CORS
Causa: `supabase-js` manda `x-supabase-api-version` en `/auth/v1/token` y la lista `Access-Control-Allow-Headers` de nginx no lo traía; `curl` con la lista corta no lo mostraba. Se agregó a la plantilla y al nginx de `msp_prueba`. Lección: probar el login desde un navegador real, no solo con `curl`.
Motivo extra: el E2E saltaba todo en silencio («sin credenciales válidas») porque el login fallaba; mirar consola y red antes de culpar a las claves.

2026-11-22 | #vps #adopcion #migracion | Se adoptó en sitio la base `misociopyme` del DBA en vez de crear una aparte. Motivo: respetar el trabajo del DBA y que QA y prod compartan nombre. Trampas: los `auth` y `storage` de juguete se guardan en un esquema temporal y se retiran para que GoTrue y storage-api creen los reales; `auth.uid/role` deben ser de `supabase_auth_admin`; el fixture de las suites no corre en la base real (se usa una copia `misociopyme_ensayo`); nginx bloquea `/auth/v1/admin` público, usar 127.0.0.1:9999. Quedó `gsdm_admin` (BYPASSRLS) del DBA sin tocar.

2026-11-22 | #vps #cierre | Retirado `msp_prueba` y rol `misociopyme_app`; `gsdm_admin` sin BYPASSRLS/CREATEDB/acceso a la base. Motivo: una sola base y verificación de clúster en verde. Las suites ya no corren en la base real: `sql-remoto.mjs --ensayo` usa una copia temporal. Trampa: `pg_dump` como `postgres` no escribe en directorios de root; redirigir desde el shell root.

2026-11-22 | #rls #auditoria | `admin_auditoria` solo la leía service_role pero la pantalla Actividad la consulta con la sesión: 403 para el dueño (no se veía porque el E2E de dueño nunca había corrido). 0031 agrega política `es_owner()` solo para SELECT; escribir sigue siendo de service_role.

## 2026-11-22 | #vps #dba #seguridad | El DBA administra misociopyme como miembro del dueño
Decisión: `gsdm_admin` entra a `misociopyme` con control total vía membresía en `misociopyme_owner` (no superusuario, sin BYPASSRLS, sin otras bases).
Motivo: el DBA administra el sistema; se descartó devolverle `misociopyme_app` (segunda puerta sin RLS) y un rol solo de lectura (no alcanza para administrar).
Trampa: ve datos de todas las empresas y sus cambios a mano separan la base de `supabase/migrations/`; que pasen por migraciones.

## 2026-11-22 | #vps #latencia | La lentitud es distancia, no código
Decisión: se dedupe solo la carga de auth; el resto se resuelve cambiando de servidor o con un proxy bajo el dominio de la app.
Motivo: ~230 ms de RTT y preflight CORS por URL distinta (Chrome cachea por URL completa). Los "pedidos duplicados" por pantalla eran un artefacto del script de medición (el log de nginx muestra un solo GET).
Trampa: no volver a perseguir duplicados por pantalla; contar en el log de nginx, no con eventos de Playwright.

## 2026-11-22 | #vps #corte | A producción pasan migraciones, no la base
Decisión: flujo local → QA (sistema local + BD en VPS) → productivo; la BD productiva recibe las migraciones en orden con sus pruebas.
Motivo: copiar la base de QA pisaría datos de clientes. Solo la primera vez, sin clientes, se puede restaurar una copia.

## 2026-11-24 | #git #produccion | La rama local es la versión oficial; se fusiona origin/main con -s ours
Decisión: el contenido es el de esta rama; `origin/main` (renombres del DBA a `db/` y `VITE_PG_*`, sin 0030/0031 ni `infra/vps`) se incorpora solo como historial.
Motivo: el DBA partió del 14/11 y no tiene el cobro con Flow ni la plantilla de VPS; copiar lo suyo habría perdido eso. Con `-s ours` el push avanza sin `--force`.
Trampa: `-s ours` no trae nada de su árbol; si el DBA corrige algo allá, hay que portarlo a mano.

## 2026-11-24 | #netlify #produccion | Variables VITE_PG_* y producción sobre la API de QA (opción A)
Decisión: se renombran las variables del código a `VITE_PG_*` (Netlify ya las tiene) y producción sigue sobre la API de QA mientras no haya VPS propio.
Motivo: sin clientes, es lo de menor esfuerzo y está todo probado ahí. `api-prd` solo tiene PostgREST y el DBA no quiere GoTrue ni storage en ese servidor.
Trampa: producción y QA comparten base hasta cambiar `VITE_PG_URL`; migrar a otro servidor es cambiar esa variable y pasar los datos.

## 2026-11-24 | #funciones #vps | Contenedor de funciones recreado con el script del repo
Decisión: `misociopyme-funciones` (root, sin límites, todos los permisos de Deno) se reemplazó por `misociopyme-fn` (usuario 1993, 128 MB, solo lectura, permisos mínimos).
Motivo: la `service_role` del entorno quedaba al alcance de cualquier fallo de una función. El código servido era idéntico al repo.
Trampa: el script rechaza si el nombre ya existe; para recargar secretos hay que quitar el contenedor y volver a correrlo (el entorno se fija al crearlo).

2026-11-25 | #vps #roles #qa | Renombrados `supabase_auth_admin` → `<p>_auth_admin` y `supabase_storage_admin` → `<p>_storage_admin` (en QA: `misociopyme_auth_admin`, `misociopyme_storage_admin`).
Decisión: nombres por proyecto en vez de nombres de Supabase, para no confundirlos con el Supabase del cliente en PRD y para que cada desarrollo tenga sus propios dueños de esquema.
Motivo: `ALTER ROLE ... RENAME` conserva el OID, así que dueños, ACLs y memberships no cambian. Además hubo que actualizar `pg_db_role_setting` (`role=` de `<p>_auth` y `<p>_storage`), el GUC `storage.super_user`, `storage.env` (`DB_SUPER_USER`) y la plantilla VPS.
Trampa: storage-api trae `supabase_storage_admin` como valor por defecto en `migrations/tenant/0002-storage-schema.sql`; sin el GUC `storage.super_user` volvería a crear ese rol.

2026-11-25 | #vps #nombres #qa | Plantillas de correo con nombre del desarrollo: `/srv/correos_msp` → `/srv/misociopyme_correos` y sitio nginx `msp_correos` → `misociopyme_correos`.
Decisión: todo lo propio de un desarrollo lleva su nombre; lo universal (imágenes Docker del proveedor, roles compartidos `anon`/`authenticated`/`service_role`, CloudBeaver, `default`) se queda.
Motivo: evitar abreviaturas (`msp`) que no identifican el proyecto y que se confunden entre ambientes.
Trampa: la carpeta va fuera de `/srv/<p>` porque nginx no puede leer ahí (solo root); GoTrue no se toca porque apunta al puerto y al archivo, no a la ruta.

## 2026-11-29 | #registro #seguridad #planes | Registro autónomo desde la landing
Decisión: prueba de 15 días Socio Pro creada por la función pública `registro`, con captcha Turnstile, tope 3/IP y 2/correo en 24 h, e invitación por correo (la persona define su clave en /restablecer). Asistente limitado al tope del plan básico mientras la prueba autorregistrada no pague.
Motivo: quitar el paso por WhatsApp sin abrir una puerta para crear cuentas en masa ni gastar OpenAI. La marca va en tabla aparte (`empresas_autoregistro`, solo service_role escribe) y no en una columna de `empresas`, para no tocar `proteger_empresa` y que el admin de empresa no pueda quitársela.
Trampa: no revelar si el correo existe (misma respuesta). La IP sale de X-Real-IP, que nginx sobrescribe; si se cambia el proxy, revisar que siga así o el tope por IP se puede saltar.

## 2026-11-29 | #landing #registro | Landing rediseñada: el asistente y los reportes como diferencia
Decisión: la landing compite contra otros POS por el asistente IA integrado y la analítica de venta. La portada dice qué es («El punto de venta que te responde.» + una frase de contexto) y después viene una demo donde el visitante escribe una pregunta y recibe una respuesta de ejemplo. Fondo piedra en vez de crema, terracota solo como acento y la letra Geist, la misma de la app.
Motivo: un listado de funciones (caja, stock, mesas) es igual al de la competencia. Las respuestas de la demo son fijas y se eligen por palabra clave en el navegador, sin llamar a la IA, para que no haya costo ni abuso.
Trampa: los botones de los planes siguen yendo a WhatsApp hasta que Flow esté en producción. Para cambiar de plan hay que escribirnos (no hay autoservicio); cancelar sí se hace desde la app.

## 2026-11-29 | #landing | Marketing: vender la IA y el quiebre, no la caja
Decisión: la landing abre con la predicción de quiebre y el asistente; las funciones de caja van al final como «lo que ya esperas». Orden problema → demo → quiebre → comparación → planes (StoryBrand + posicionamiento de April Dunford frente a «una caja común»).
Motivo: el POS es commodity; lo único y cierto es la fecha de quiebre (la RPC de reposición proyecta 60 días por día de semana sobre disponible + tránsito) y el asistente con datos propios.
Trampa: no prometer «analítica avanzada» más allá de eso; la cifra de IHL Group (quiebres > US$1 billón/año) es dato externo citado, no prueba propia. Testimonios solo reales.

## 2026-11-29 | #landing | La portada dice primero que es un punto de venta
Decisión: la categoría va en el primer pantallazo (titular «La caja que sabe qué se te acaba.», primera frase «Sistema de punto de venta e inventario…», maqueta de la caja junto al chat). Lo innovador va como diferencia dentro de la categoría, no en vez de ella.
Motivo: los POS que más venden (Shopify POS, Toast, Square, SumUp) nombran la categoría en el titular o el subtítulo; sin eso el visitante no sabe qué es y la IA queda flotando.
Trampa: no usar «POS» solo; en Chile suele entenderse como la máquina para pagar con tarjeta. Decir «punto de venta» o «caja».

## 2026-11-29 | #registro #landing #planes | Contratar un plan sin pasar por WhatsApp
Decisión: botón de plan → `/registro?plan=x`; la app guarda el plan en localStorage y, al entrar el admin, AuthGuard lo manda a Configuración → Plan y suscripción con ese nivel marcado (SuscripcionFlow lo consume y lo borra).
Motivo: se descartó pasar el plan en el `redirectTo` de la invitación: si GoTrue no acepta la URL con parámetros vuelve al SITE_URL y se rompe la creación de contraseña.
Trampa: si el correo se abre en otro equipo el plan no viaja; se elige igual en Configuración (el registro lo avisa).

## 2026-11-29 | #registro #vps #produccion | Lecciones del despliegue del registro en QA
Decisión: migraciones en el VPS se aplican con `set role <base>_owner` y terminan con `notify pgrst, 'reload schema'`; cada función nueva se agrega a la regex de nginx.
Motivo: como `postgres` las tablas quedaban de otro dueño y `_estado_ia` fallaba; sin recargar, PostgREST no veía `registro_permitido` (500 «Error interno»); sin la regex, 404.
Trampa: `api.misociopyme.cl` apunta a producción, no a QA: QA se prueba por túnel (`qa.local/`). En GoTrue, `http://localhost:5173` sin `/**` no acepta rutas y redirige al sitio.
Trampa: en AuthGuard no decidir con `profile` nulo: al iniciar sesión la sesión llega antes que el perfil.

## 2026-11-29 | #registro #plan | Plan elegido guardado en la cuenta, no solo en el navegador
Decisión: la función `registro` pone `plan_elegido` en los metadatos de la invitación de GoTrue; al primer ingreso la app lo copia a localStorage y lo borra de la cuenta.
Motivo: con solo localStorage, quien abre el correo en otro equipo (p. ej. el celular) llegaba al inicio sin su plan. Se descartó una columna en `empresas_autoregistro`: pedía cambiar la migración 0032 y una política RLS para leerla.
Trampa: en QA local, mandar `X-Real-IP` falso desde el proxy de Vite hace que Cloudflare rechace el captcha real (no calza con la IP del navegador).

## 2026-11-29 | #planes #flow | Cambio de plan en autoservicio
Decisión: Flow cobra el plan nuevo desde el próximo cobro (`changePlan` con `startDateOfNewPlan`); la base decide cuándo rige: una subida al tiro, una bajada o cambio de período cuando llega pagado el primer cobro del período nuevo. Solo se anula una bajada.
Motivo: el prorrateo inmediato de Flow no está documentado y falla con un cobro pendiente («pending invoice»). Subir y cancelar devuelve al nivel pagado, para que no salga gratis.
Trampa: `reconciliarPrecio` no debe tocar una suscripción con `nivel_siguiente` (pisaría el plan programado en Flow). Socio queda solo tienda (sin bodega, mesas ni cocina) para empujar a Pro/Pro Max.
Trampa: la fecha del plan nuevo sale de `period_end` de la suscripción (no de `next_invoice_date`): en sandbox la otra fecha hacía fallar `changePlan`. El día de cobro puede correrse un día.

## 2026-11-29 | #planes #flow | Retención al cancelar y reactivación
Decisión: cancelar en 3 pasos (motivo obligatorio → oferta 30 % por 2 cobros + lo que pierde → escribir CANCELAR). La oferta es una vez por empresa y solo plan mensual (índice único en `bajas_flow`). Reactivar = suscripción nueva en Flow para el mismo cliente con `subscription_start` = fin del período pagado; la base pasa a seguir esa.
Motivo: en Flow no existe `/subscription/reactivate`, y `addCoupon` falla en una suscripción ya cancelada («no charges to create»): el cupón se aplica antes de cancelar, nunca después. Sin reactivación, el admin con cancelación programada quedaba sin ninguna acción en la pantalla.
Trampa: si la base rechaza la reactivación, la función cancela al tiro la suscripción nueva para que no cobre doble. El cupón se crea uno por empresa (no se reutiliza un id fijo, que cambia entre sandbox y producción).

## 2026-11-29 | #planes #datos #privacidad | Exportación CSV 30 días y conservación 12 meses
Decisión: el admin de la empresa descarga sus datos en CSV mientras el plan esté vigente y hasta 30 días después del bloqueo; se guardan 12 meses y después el admin general puede borrarlos. El admin general exporta sin plazo (migración asistida).
Motivo: descargar los datos propios es gratis (es lo que corresponde y evita reclamos); lo que se cobra es la migración asistida. Hay que dejar la retención escrita en los términos del servicio.
Trampa: el borrado conserva la fila de la empresa a propósito: borrarla arrastra en cascada cobros_flow y suscripciones_flow (respaldo contable). Las tablas con RESTRICT obligan a borrar en orden; las cuentas se eliminan de Auth desde admin-users, no desde SQL.

## 2026-12-20 | #qas #flow #vps | Dejar la mejora de planes funcionando en QAS
Decisión: QAS se sirve desde el stack `misociopyme_qa-*`; el stack viejo `misociopyme-*` no recibe tráfico de `api-qa`. Prueba de tarjeta con Flow omitida.
Motivo: el sandbox de Flow redirige a `web.flow.cl` (probado desde el servidor y el PC, con firma válida); no es falla nuestra. No se apuntó a `www.flow.cl/api` porque cobraría de verdad.
Trampa: la copia de QAS nació con marcadores de ~6 caracteres en los secretos (JWT, SMTP, Turnstile, SYNC): revisar uno a uno. Tras migrar, recargar PostgREST (`pg_notify('pgrst','reload schema')`). El service worker sirve la CSP vieja: probar en incógnito. La CLI de Netlify del proyecto está enlazada a producción: no usar `env:set` ahí.

## 2026-12-20 | #registro #seguridad | Registro con clave y correo verificado después
Decisión: la clave se pide en el formulario, `createUser` con `email_confirm: true` y `app_metadata.email_verificado=false`; se entra al tiro. El correo se confirma con enlace HMAC sin estado (sin tabla) y `suscripcion` bloquea contratar/cambiar/reactivar hasta confirmar.
Motivo: el enlace de «definir clave» cortaba el flujo plan→cuenta→pago. Se descartó dejar el correo sin verificar (permitiría contratar con correos ajenos).
Trampa: un correo ya registrado no se revela; la función responde igual y el login falla. Cuentas antiguas no tienen el campo (undefined) y se tratan como verificadas.

## 2026-12-20 | #registro #seguridad | Pre-registro de correo ajeno (hallazgo del security-review)
Decisión: si alguien se registra con un correo cuya cuenta nunca se confirmó, se envía al titular un enlace «Liberar mi correo» (firmado, requiere un clic) que borra esa cuenta y su empresa; luego se registra con su propia clave.
Motivo: la cuenta usable con clave elegida permitía a un tercero quedarse con el correo ajeno. Se descartó revocar sesiones (no hay API por id de usuario y la clave del tercero seguía valiendo) y reemplazar la clave sin prueba de correo (otro tercero podría robar cuentas sin confirmar).
Trampa: confirmar el correo desde un enlace recibido por error deja verificada la cuenta del tercero; el correo avisa «si no creaste una cuenta, ignora».
