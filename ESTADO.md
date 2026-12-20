Actualizado: 2026-11-29

## Último realizado
- **Exportación y conservación (0035, aplicada en QA)**: el admin descarga sus datos en CSV (10 conjuntos) mientras esté vigente y hasta 30 días después del bloqueo; se guardan 12 meses y luego el admin general puede borrarlos. El admin general exporta sin plazo.
- Frontend: `ExportarDatos` en Configuración → Plan y suscripción («Tus datos»), en la pantalla de bloqueo (desplegable) y en la consola (tarjeta «Datos de la empresa» con «Borrar datos» cuando corresponde). `CancelarSuscripcion` avisa los plazos.
- admin-users con acción `purgar_empresa` (borra cuentas de Auth), desplegada en el contenedor de QA.
- Antes: retención y reactivación (0034) probadas por el usuario en localhost.
- Pruebas en ensayo: exportación 27/27, seguridad sin fallos reales. Typecheck y lint OK.

## En curso / a medias
- Nada. El usuario probó la descarga de CSV en localhost:5173 y quedó bien. «Borrar datos» no se ha probado desde la pantalla porque ninguna empresa de QA lleva 12 meses bloqueada; está cubierto por pruebas SQL.

## Siguiente paso
- Aviso al DBA (`docs/AVISO_DBA_2026-11-29.md`, ya incluye 0033, 0034, 0035, suscripcion y admin-users) → producción → push app y landing.
- Escribir en los términos del servicio la retención (30 días para descargar, 12 meses guardados).
- Definir `AVISO_REGISTRO_EMAIL`.

## Ojo
- `sql-remoto.mjs` sin `--ensayo` aplica en la base real como `postgres`. La salida no marca fallos: comparar esperado/obtenido por prefijo (seguridad tiene 4 esperados descriptivos que no calzan por prefijo pero están bien).
- El VPS al que nos conectamos es **QA**: ahí están las migraciones 0001–0035 (verificadas el 29/11 por el objeto que crea cada una; la base no tiene tabla de registro). Producción la aplica el DBA con el aviso.
- `misociopyme-fn` de QA usa `APP_URL` y `FUNCIONES_URL_PUBLICA` a localhost y Flow sandbox: correcto para QA, no copiar a producción.
- `docs/AVISO_DBA_*` no se suben. No escribir IP, dominios de servidor ni claves en el repo.
- Nada tiene commit ni push.

Detalle en bitácora: #planes #datos #flow #registro #vps
