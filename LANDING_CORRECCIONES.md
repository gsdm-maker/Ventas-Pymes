# Guía de la landing · misociopyme.cl

**Fecha:** 14-11-2026
**Para quién:** quien arme o corrija la página.
**Objetivo:** que la landing explique qué hace el sistema y lleve a elegir un plan, prometiendo exactamente lo que el sistema entrega.

Sirve para corregir la página actual o rehacerla desde cero. Los textos entre comillas (bloques `>`) son el texto final; las viñetas son notas para quien diseña.

> **Actualización 20-12-2026:** esta guía quedó superada por el rediseño (rama `rediseno-2026-11-29` del repo de la landing). Cambios vigentes: el CTA principal lleva al registro autónomo (`/registro?plan=s|m|l`), no a WhatsApp; hay una franja de **asesoría gratis** sobre la portada (WhatsApp); los precios y el orden de secciones son los de `index.astro`. Para apuntar la landing a QAS se define `PUBLIC_APP_URL` en el build.

---

## 0. Estructura de la página

| # | Sección | Para qué está |
|---|---|---|
| 1 | Portada | Decir qué es en 5 segundos y llevar a la prueba o a los planes |
| 2 | Para quién es | Que la tienda y el restaurante se reconozcan |
| 3 | Qué hace | Mostrar las funciones con ejemplos del día a día |
| 4 | Por qué confiar | Sin conexión, varios locales, permisos, datos seguros |
| 5 | **Planes** | **La sección principal:** elegir y empezar |
| 6 | Preguntas frecuentes | Resolver las dudas antes de escribir |
| 7 | Cierre | Repetir la prueba gratis y WhatsApp |

- Menú superior: Funciones · Planes · Preguntas · botón **Prueba gratis**.
- El botón **Ver planes** de la portada baja a `#planes`.
- En celular todo va en una columna, sin desplazamiento horizontal.

---

## 1. Portada

> **Vende, controla tu stock y ordena tu negocio desde el celular.**
> Mi Socio Pyme es el sistema de ventas e inventario para tiendas y restaurantes. La caja sigue vendiendo aunque se corte internet.
> Botones: **Pruébalo gratis 15 días** · **Ver planes**
> Debajo, en chico: *Sin tarjeta · Sin permanencia · Desde $10.000 al mes*

- Imagen: la pantalla de venta (POS) en un celular o tablet, con productos y el total.

---

## 2. Para quién es

Dos tarjetas lado a lado (una sobre otra en celular).

> **Tiendas**
> Ropa, almacén, ferretería, bazar, accesorios. Vende con lector de código de barras, maneja tallas y colores y recibe la mercadería por caja (también escaneando con la cámara del celular).

> **Restaurantes y cafeterías**
> Mesas, cuentas abiertas y pedidos que llegan a la cocina. Las bebidas descuentan stock; los platos no hace falta inventariarlos.
> *Desde el plan Socio Pro.*

---

## 3. Qué hace

Un bloque por función: título, dos o tres líneas con un ejemplo y una imagen de la pantalla. Orden sugerido:

**3.1 Vender y cobrar**
> **Cobra en segundos.**
> Escanea el producto o búscalo por nombre, cobra en efectivo (con cálculo de vuelto), débito, crédito o transferencia, y entrega el voucher. Cada venta descuenta el stock al momento.
- Incluido en **todos** los planes.
- No decir "boleta electrónica": el sistema entrega un **voucher interno** (ver pregunta frecuente).
- No decir que cobra con tarjeta: el sistema **registra** el pago, no es un terminal de pago ni una pasarela.

**3.2 Inventario siempre al día**
> **Sabe cuánto tienes, en cada local.**
> Stock por tienda y bodega, historial de cada movimiento y traspasos entre locales sin contar dos veces. Entradas y salidas rápidas para mermas, consumo interno o ajustes.

**3.3 Alertas y reposición**
> **Entérate antes de que se acabe.**
> El sistema avisa qué productos están bajo el mínimo o por agotarse y arma la lista de lo que hay que reponer.
- Incluido en **todos** los planes.

**3.4 Recibir mercadería, también por caja** *(nuevo)*
> **Ingresa la factura tal como llega.**
> Escribe lo que dice la factura (3 cajas a $25.000) y el sistema guarda 150 unidades a $500 cada una. Si llega un producto nuevo, lo creas en el momento, con su caja incluida.
> Define «Caja x50» o «Pack x6» con su propio precio y código de barras: en la venta eliges unidad o caja y el stock se cuenta siempre en unidades.
- Unidades de medida a elección del negocio (unidad, kilo, litro, metro…).
- Las cajas no aplican a productos con tallas y colores; no hace falta decirlo aquí.

**3.5 Tallas y colores**
> **Una polera, todas sus tallas y colores.**
> Cada combinación con su stock y su código, sin crear un producto por cada una.

**3.6 Restaurante**
> **Mesas, cuentas y cocina en el mismo sistema.**
> Abre la cuenta de la mesa, suma pedidos y la cocina los ve en su pantalla. Al cobrar, se descuenta el stock de lo que sí se inventaría.
- Desde **Socio Pro**.

**3.7 Asistente IA**
> **Tu socio que responde sobre tu negocio.**
> Pregúntale qué se vendió más esta semana, qué productos están por agotarse o cuánto vendiste ayer. Responde con los datos de tu propio negocio.
> Incluido en todos los planes: 8, 40 o 150 mensajes al día según el plan.

**3.8 Reportes**
> **Tus números, claros.**
> Ventas del día y del mes, por medio de pago y por producto.
- Socio: del día y del mes. Socio Pro y Pro Max: completos.

---

## 4. Por qué confiar

Cuatro íconos con una línea cada uno.

> **Vende sin internet.** Si se corta la conexión, la caja sigue vendiendo y todo se sincroniza al volver.
> **Varios locales.** Tiendas y bodegas con su propio stock.
> **Cada uno ve lo suyo.** Usuarios con su clave y acceso solo a lo que les corresponde.
> **Tus datos protegidos.** Cada negocio ve solo su información.

- **Ojo con "funciona sin internet":** sin conexión funcionan **la venta y la salida rápida**. La recepción de mercadería, los traspasos y la configuración necesitan conexión. Por eso el texto dice "vende sin internet" y no "todo funciona sin internet".

---

## 5. Planes (sección principal, `#planes`)

### 5.1 Encabezado

> **Elige tu plan**
> Todos incluyen ventas, inventario, alertas y el asistente IA. Precios mensuales con IVA incluido y sin permanencia.

### 5.2 Tabla de planes

| | **Socio** | **Socio Pro** ⭐ Más elegido | **Socio Pro Max** |
|---|---|---|---|
| **Precio** | **$10.000/mes** | **$20.000/mes** | **$30.000/mes** |
| Frase | Tu tienda vendiendo y ordenada desde hoy | Para crecer con más locales o un restaurante | Sin límites, para negocios con más movimiento |
| Ventas y caja (POS) | ✅ | ✅ | ✅ |
| Inventario y productos | ✅ | ✅ | ✅ |
| Entradas y salidas rápidas | ✅ | ✅ | ✅ |
| Recepción de mercadería, también por caja | ✅ | ✅ | ✅ |
| Cajas y packs | ✅ | ✅ | ✅ |
| Tallas y colores | ✅ | ✅ | ✅ |
| Vouchers internos | ✅ | ✅ | ✅ |
| Alertas y reposición de stock | ✅ | ✅ | ✅ |
| Bodega y traspasos | ✅ | ✅ | ✅ |
| Vende sin internet | ✅ | ✅ | ✅ |
| Productos | Hasta 200 | Hasta 2.000 | Sin límite |
| Locales (tiendas y bodegas) | Hasta 2 | Hasta 5 | Sin límite |
| Usuarios | Hasta 3 | Hasta 8 | Sin límite |
| Reportes | Del día y del mes | Completos | Completos |
| Permisos a medida por usuario | — | ✅ | ✅ |
| Restaurante: mesas, cocina y cuentas abiertas | — | ✅ | ✅ |
| Asistente IA | 8 mensajes al día | 40 mensajes al día | 150 mensajes al día |
| Botón | Empezar con Socio | Empezar con Socio Pro | Empezar con Socio Pro Max |

- Socio Pro queda destacado ("Más elegido").
- Nota bajo la fila de productos: *Un producto con tallas y colores cuenta como 1 producto.*
- En celular, cada plan va en su propia tarjeta con lo que incluye; la tabla completa puede ir plegada ("Comparar planes").
- Los botones abren WhatsApp con el plan elegido (no hay registro automático: la cuenta la activa el equipo). Mensaje: `Hola, quiero empezar con el plan <nombre del plan>.`

### 5.3 Plan anual

Junto a la tabla o justo debajo, destacada.

> **Plan anual · Socio Pro Max**
> Todo lo de Socio Pro Max por **$330.000 al año**.
> Pagas 11 meses y **el mes 12 es gratis** (equivale a $27.500 al mes).
> Botón: **Quiero el plan anual**

- Solo existe un plan anual y siempre es Socio Pro Max.

### 5.4 "A medida" y "Licencia de dueño" (sin precio)

Dos tarjetas bajo la tabla.

> **¿Necesitas algo distinto?**
> Armamos un plan a medida con los módulos, locales y usuarios que tu negocio necesita.
> Botón: **Pedir cotización**

> **¿Prefieres pagar una sola vez?**
> Con la licencia de dueño usas el sistema sin mensualidad. Te enviamos una cotización según tu negocio.
> Botón: **Pedir cotización**

- **No publicar precio** en ninguna de las dos.
- Los botones abren WhatsApp con el mensaje ya escrito:
  - A medida: `Hola, quiero cotizar un plan a medida para mi negocio.`
  - Licencia: `Hola, quiero cotizar la licencia de dueño de Mi Socio Pyme.`
- Formato: `https://wa.me/<NÚMERO>?text=<mensaje codificado>`, con el mismo número que ya está en la página.
- Si se prefiere un formulario: nombre, negocio, rubro (tienda, restaurante o ambos), cantidad de locales y teléfono.

### 5.5 Prueba gratis

> **Pruébalo gratis 15 días** con todo lo de Socio Pro, incluido el restaurante y el asistente IA. Sin tarjeta.
> Botón: **Empezar prueba gratis**

- "Sin tarjeta" es correcto: la prueba la activa el equipo y no pide medio de pago. Si eso cambia, hay que quitarlo.

---

## 6. Preguntas frecuentes

**¿Sirve si tengo una sola tienda?**
Sí. El plan Socio está pensado para eso y crece contigo si abres otro local.

**¿Necesito internet para vender?**
No. Si se corta la conexión, la caja sigue vendiendo y las ventas se sincronizan al volver. Para recibir mercadería, hacer traspasos o cambiar la configuración sí se necesita conexión.

**¿Maneja tallas y colores?**
Sí, cada combinación con su stock y su código. Un producto con varias tallas cuenta como 1 producto en tu plan.

**¿Puedo vender por caja y por unidad el mismo producto?**
Sí. Le agregas una caja o pack con su precio y su código de barras, y en la venta eliges unidad o caja. El stock se lleva siempre en unidades, así que no se descuadra. (No aplica a productos con tallas y colores.)

**¿Qué diferencia hay entre los planes?**
Todos traen ventas, inventario, alertas y venden sin internet. Lo que cambia es el tamaño: cuántos productos, locales y usuarios puedes tener, y si incluye restaurante, permisos por usuario y reportes completos.

**¿Qué pasa si llego al límite de mi plan?**
No pierdes nada. Todo lo que ya tienes sigue funcionando; solo no puedes agregar más hasta que cambies de plan. El sistema te avisa antes de llegar.

**¿Puedo cambiar de plan cuando quiera?**
Sí, puedes subir o bajar de plan en cualquier momento. No hay permanencia.

**¿Qué pasa cuando se acaban los mensajes del asistente?**
Se renuevan al día siguiente. Si los usas mucho, puedes subir a un plan con más mensajes.

**¿Tienen pago anual?**
Sí: Socio Pro Max por $330.000 al año, con un mes gratis.

**¿Puedo comprar el sistema en vez de pagar mensual?**
Sí, con la licencia de dueño. Escríbenos y te enviamos una cotización.

**¿Emite boleta electrónica?**
Por ahora el sistema entrega vouchers internos. La boleta electrónica viene pronto como un extra opcional.
*(Mantener o quitar según se decida; no prometer fecha.)*

**¿Cobra con tarjeta?**
El sistema registra el pago en efectivo, débito, crédito o transferencia; el cobro con tarjeta lo haces con tu máquina de siempre.

---

## 7. Cierre

> **Tu negocio ordenado desde hoy.**
> Pruébalo 15 días gratis, sin tarjeta.
> Botones: **Empezar prueba gratis** · **Hablar por WhatsApp**

- Pie de página: contacto, WhatsApp, términos y privacidad.

---

## 8. Qué cambia respecto de la página actual

1. Los planes S, M y L pasan a llamarse **Socio**, **Socio Pro** y **Socio Pro Max**.
2. **POS** en todos los planes (hoy aparece solo en L).
3. **Restaurante** desde **Socio Pro** (hoy solo en L). Quitar del plan L "para tiendas y restaurantes con más movimiento".
4. **Alertas y reposición** en todos los planes (hoy desde M).
5. Cada plan muestra sus **límites**: productos, locales y usuarios.
6. **Mensajes de IA**: 8, 40 y 150 al día (hoy 30, 150 y 600).
7. Nuevas: tarjeta **Plan anual**, bloque **A medida / Licencia de dueño**, **prueba gratis** de 15 días.
8. Nuevas funciones descritas: **asistente IA**, **recepción y venta por caja**, unidades de medida.
9. "Funciona sin internet" pasa a **"Vende sin internet"** (sección 4).
10. Se agregan secciones **Para quién es**, **Por qué confiar** y **Cierre**, y las preguntas frecuentes nuevas.

---

## 9. Lista de revisión antes de publicar

- [ ] Las secciones están en el orden de la sección 0 y el menú lleva a Funciones, Planes y Preguntas.
- [ ] Los nombres dicen Socio, Socio Pro y Socio Pro Max en toda la página (menú, tabla, botones, preguntas).
- [ ] No queda ninguna mención a "Plan S", "Plan M" o "Plan L".
- [ ] Los números coinciden con la tabla: productos 200/2.000/sin límite, locales 2/5/sin límite, usuarios 3/8/sin límite, IA 8/40/150.
- [ ] POS, alertas y cajas y packs en los tres planes; restaurante desde Socio Pro.
- [ ] Anual: $330.000, solo Socio Pro Max.
- [ ] A medida y licencia de dueño sin precio, con botón que abre WhatsApp con el mensaje correcto.
- [ ] No se promete boleta electrónica, cobro con tarjeta ni que *todo* funcione sin internet.
- [ ] Se ve bien en celular (tarjetas una sobre otra, sin desplazamiento horizontal).
- [ ] Precios con punto de miles y sin decimales ($10.000) e "IVA incluido".
