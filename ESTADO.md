Actualizado: 2026-12-20

## Último realizado
- Registro autónomo en código (sin commit): la clave va en el formulario, la cuenta se crea con `email_confirm: true` y la app inicia sesión al tiro; AuthGuard lleva al plan elegido en la landing.
- Correo verificado después: enlace firmado (HMAC, 7 días) por Resend, función nueva `verificar-correo` (verificar y reenviar con espera de 2 min), pantalla `/verificar-correo` y aviso con botón «Reenviar correo» en SuscripcionFlow.
- `suscripcion` bloquea contratar, cambiar y reactivar mientras `app_metadata.email_verificado === false` (cuentas antiguas sin el campo siguen igual).
- Security-review hecho: hallazgo de pre-registro de correo ajeno corregido (enlace «Liberar mi correo», acción `liberar` en `verificar-correo`). Landing: franja de asesoría gratis, transiciones de color suaves y `PUBLIC_APP_URL` para QAS; la paleta aprobada por el usuario el 20/12.
- Typecheck y lint sin errores. Landing rediseñada lista en `Desktop\GSDM\landing-repo` (rama `rediseno-2026-11-29`, sin subir).

## En curso / a medias
- Las funciones `registro`, `verificar-correo` y `suscripcion` NO se probaron (no hay deno ni acceso a QAS desde aquí). Falta probarlas en QAS (incluido `liberar`).

## Siguiente paso
- Pedir al DBA desplegar las 3 funciones y `config.toml` en QAS; probar: registro con plan → entra al tiro → aviso de correo → enlace → contratar.
- Landing: para QAS definir `PUBLIC_APP_URL` en el build (ya soportado); sin definir apunta a producción. Franja de asesoría gratis agregada sobre la portada.

## Ojo
- Un correo ya registrado no se revela: el formulario muestra «No pudimos entrar con esos datos» al fallar el login.
- Flow sandbox sigue caído; producción no tiene la mejora. No subir `main` antes.
- Nada commiteado ni desplegado. `docs/AVISO_DBA_*` y `docs/ACUERDO_*` no se suben. No escribir IP ni claves en el repo.

Detalle en bitácora: #registro #seguridad #planes #qas
