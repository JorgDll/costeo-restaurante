# Criterios de aceptación

> Cómo se mide, a nivel técnico, que una tarea, un módulo o la app están **terminados**. Complementa a [OUTCOME.md](OUTCOME.md), que define el "terminado" desde la experiencia. Cada criterio tiene un ID (`AC-…`) y se verifica con una prueba registrada en [TESTS.md](TESTS.md) o con la evidencia indicada.
>
> El coordinador revisa contra este documento antes de abrir el PR dev→main.

## 1. Definición de terminado (DoD) global

Una tarea está terminada cuando cumple **todo** lo siguiente:

1. Cumple los criterios `AC-…` de su módulo y no rompe los de otros.
2. `pnpm lint`, `pnpm typecheck` y `pnpm test` en verde, localmente y en CI.
3. Las reglas de negocio que toca tienen pruebas automatizadas que citan su `BR-xx`.
4. Cobertura de `apps/api/src/domain/**` ≥ 90 % de líneas.
5. Están actualizadas las docs afectadas: [API.md](API.md) (estado ✅), [DATABASE.md](DATABASE.md), [TESTS.md](TESTS.md) y el README si cambian los comandos.
6. Las migraciones de Prisma están commiteadas si cambió el esquema.
7. Commits en español, en imperativo, y **firmados con `Co-Authored-By`** si los hizo un agente (lo obliga el hook).
8. Sin secretos, sin `console.log` de depuración, sin `any` injustificado.
9. Las pantallas nuevas cumplen el checklist de [DESIGN.md §10](DESIGN.md#10-revisión-de-diseño).
10. El coordinador revisó el cambio y no quedan issues de feedback abiertos para esa tarea.

Una **entrega** (S0 a S4) está terminada cuando todas sus tareas cumplen la DoD, la demo de la entrega funciona con la semilla, y Jorge aprueba y mergea el PR dev→main.

## Resultados O1–O5

| ID | Dado / Cuando / Entonces | Verificación |
|----|--------------------------|--------------|
| **O1** | **Dado** un plato con receta registrada y precios completos, **cuando** el dueño lo consulta, **entonces** ve su costo, precio de venta, ganancia bruta y margen; la API responde en < 300 ms y la UI llega al dato en ≤ 2 interacciones desde el inicio. | Prueba unitaria del cálculo + integración `GET /dishes/:id` + demo cronometrada (< 1 min) |
| **O2** | **Dado** un ingrediente usado en varios platos, **cuando** se registra una compra con un precio distinto, **entonces** el costo de todos esos platos refleja el nuevo precio en la siguiente consulta, sin ninguna acción adicional, y se reevalúan sus alertas de margen. | Prueba de integración |
| **O3** | **Dado** el mes en curso con ventas, empleados y gastos, **cuando** el dueño abre el dashboard, **entonces** ve el costo operativo total y su desglose (ingredientes, personal, gastos fijos), que coincide al centavo con un cálculo manual sobre la semilla. | Prueba de integración con datos controlados + hoja de cálculo manual en `docs/evidencias/` |
| **O4** | **Dado** un margen mínimo de 30 %, **cuando** un plato queda por debajo, **entonces** se crea una alerta `MARGEN_BAJO` visible y se envía un correo. **Dado** un stock mínimo, **cuando** el stock llega a ese valor o lo baja, **entonces** se crea una alerta `STOCK_BAJO` y se envía un correo. | Pruebas unitarias y de integración (correo verificado con un transporte de prueba) + demo: la alerta llega al buzón `admin@home.tessdra.com` (webmail) o a Mailpit en contingencia |
| **O5** | **Dadas** las ventas del mes, **cuando** el dueño consulta el reporte, **entonces** ve los platos ordenados por ganancia total (más y menos rentables) y puede exportar a Excel y PDF con las mismas cifras. | Prueba de integración del reporte + verificación de que el xlsx exportado contiene los mismos totales |

## 2. Criterios por módulo

### Base: autenticación y roles

| ID | Criterio |
|----|----------|
| AC-AUTH-01 | Con credenciales válidas se recibe un token y el usuario; con inválidas, `401` y un mensaje genérico (no revela si existe el correo). |
| AC-AUTH-02 | Sin token o con un token vencido, todo endpoint protegido responde `401`. |
| AC-AUTH-03 | Para cada fila de la matriz BR-42, un rol sin permiso recibe `403`. Hay una prueba parametrizada que recorre la matriz. |
| AC-AUTH-04 | El rol INVENTARIO no recibe `salePrice`, `margin` ni `grossProfit` en las respuestas de platos. |
| AC-AUTH-05 | Las contraseñas se guardan con hash argon2/bcrypt; la columna nunca sale en una respuesta. |

### S1: ingredientes, recetas, costo y margen

| ID | Criterio |
|----|----------|
| AC-S1-01 | Conversión de unidades según BR-04; una unidad incompatible se rechaza con `400`. |
| AC-S1-02 | El `unitCostBase` de una compra es igual a `totalPrice / (quantity × factor)` (BR-05). Una compra con `totalPrice` o `quantity` ≤ 0 → `400` (BR-05); un margen mínimo fuera de 0 ≤ x < 100 → `400` (BR-18). |
| AC-S1-03 | El costo vigente es el de la compra más reciente por fecha, con desempate por registro (BR-06). |
| AC-S1-04 | El costo efectivo aplica la merma (BR-10). Crear un ingrediente con `wasteReferenceKey` copia el % de [MERMA.md](MERMA.md) con origen `REFERENCIA`; editar la merma la deja `PERSONALIZADA`; sin referencia ni valor queda 0 % y `SIN_DEFINIR`; cambiar el catálogo no altera ingredientes existentes (BR-11, BR-11b). |
| AC-S1-05 | Costo del plato = Σ líneas, con decimal exacto. Caso de referencia: carne 250 g a $0.0095/g con 10 % de merma → $2.64 (BR-13). |
| AC-S1-06 | Margen = (precio − costo)/precio × 100, redondeado a 1 decimal solo al serializar. Admite negativos (BR-17). |
| AC-S1-07 | Un plato con un ingrediente sin precio devuelve `costStatus: "INCOMPLETO"`, `cost: null` y `missing` con los ingredientes faltantes (BR-08). |
| AC-S1-08 | Cambiar una merma o una receta también recalcula los platos afectados (BR-15). |
| AC-S1-09 | No se puede borrar un ingrediente en uso; se desactiva (`409` si se intenta borrar) (BR-45). |
| AC-S1-10 | La lista de platos se puede ordenar por margen y resalta los que están bajo el mínimo. |
| AC-S1-11 | Registrar una compra de un ingrediente desactivado responde `409`; tras reactivarlo, la compra se acepta (BR-45). |

### S2: inventario y alertas

| ID | Criterio |
|----|----------|
| AC-S2-01 | Stock = Σ movimientos; una compra genera `ENTRADA` en la misma transacción. |
| AC-S2-02 | `AJUSTE` sin `reason` → `400`. |
| AC-S2-08 | Ningún movimiento deja el stock por debajo de 0: pasar a cocina sin stock suficiente, o una merma o ajuste que lo dejaría negativo → `422` con `rule: "BR-21b"`, sin cambios parciales (ninguna línea ni movimiento se guarda). También con dos solicitudes simultáneas sobre el mismo ingrediente (BR-21b). |
| AC-S2-03 | Una alerta de stock se activa cuando stock ≤ mínimo y se resuelve sola cuando stock > mínimo (BR-23). |
| AC-S2-04 | Una alerta de margen se activa cuando margen < mínimo y se resuelve cuando margen ≥ mínimo (BR-22). |
| AC-S2-05 | No se crean alertas duplicadas mientras haya una activa del mismo objeto y tipo (BR-24); lo garantiza también el índice único parcial. |
| AC-S2-06 | Al activarse una alerta se llama al notificador una sola vez; si el SMTP falla, la operación responde éxito y queda `emailSent: false` (BR-25). |
| AC-S2-07 | `GET /alerts/count` coincide con las alertas activas visibles para el rol. |

### S3: RRHH, gastos fijos y costo operativo

| ID | Criterio |
|----|----------|
| AC-S3-01 | Horas > 24, ≤ 0 o en fecha futura → `400`; un día duplicado para el mismo empleado → `409` (BR-27). |
| AC-S3-02 | Costo de personal del mes con salarios fijos prorrateados por días activos ÷ días del mes y horas × tarifa, más cargas CSS 13.25 % + seguro educativo 1.50 % + riesgo profesional 2.10 % (configurables) sobre esa planilla (BR-28, BR-29). Caso de referencia: planilla $5,600.00 → cargas $943.60 → total $6,543.60. |
| AC-S3-03 | Gasto anual = monto/12 por mes de vigencia; los gastos fuera de vigencia no cuentan (BR-30). |
| AC-S3-04 | Costo operativo = ingredientes consumidos + personal + gastos fijos, y cada componente coincide con su endpoint (BR-31, BR-32). |

### S4: órdenes, facturación, dashboard y reportes

| ID | Criterio |
|----|----------|
| AC-S4-01 | Emitir una factura calcula subtotal, impuesto y total exactos: 0 % si `sellsAlcohol = false`, la tasa configurada (7 % por defecto) si es `true`; la factura guarda la tasa aplicada (BR-34). |
| AC-S4-02 | Al pasar a `EN_COCINA`, la línea guarda `unitPrice` y `unitCost` vigentes y la factura los copia; cambiar después un precio no altera ni la orden ni la factura (BR-35). |
| AC-S4-03 | Pasar una línea a `EN_COCINA` crea `SALIDA_PREPARACION` por consumo bruto en la misma transacción (BR-21) y puede activar alertas de stock. Tomar, cancelar o facturar **no** crean movimientos. |
| AC-S4-04 | Un plato inactivo o con costo incompleto no se puede ordenar → `422` con `rule: "BR-36"`. |
| AC-S4-05 | Anular una factura no crea movimientos de inventario, pasa sus líneas a `PERDIDA` (`FACTURA_ANULADA`) y la excluye de los reportes de ventas; una factura anulada no se puede volver a anular (BR-37). |
| AC-S4-09 | Solo se permiten las transiciones de BR-21a: cancelar una línea `EN_COCINA` o marcar como pérdida una `TOMADA` → `422` con `rule: "BR-21a"`; `PERDIDA` exige motivo. Hay una prueba de cada transición válida e inválida. |
| AC-S4-10 | El reporte de pérdidas suma porciones × costo congelado de las líneas `PERDIDA` del periodo, por motivo y por plato, y no altera el costo operativo (BR-38b, BR-32). |
| AC-S4-06 | El reporte de rentabilidad ordena por ganancia total y excluye las anuladas (BR-38, BR-39). |
| AC-S4-07 | El xlsx y el PDF exportados contienen los mismos totales que el JSON del reporte (BR-40). |
| AC-S4-08 | El dashboard carga en < 2 s con la semilla completa. |

### Infraestructura (S0 y despliegue)

| ID | Criterio |
|----|----------|
| AC-INF-01 | `docker compose up -d --build` en una máquina limpia deja la app con la semilla en `http://localhost:3006` en < 5 min (RNF-12). Lo mismo con `podman compose`. |
| AC-INF-02 | El CI corre lint, typecheck y tests con un servicio Postgres en cada push a `dev` y en cada PR. |
| AC-INF-03 | En srv-fedora, el Quadlet arranca tras `postgres.service`, aplica las migraciones y `GET /api/v1/health` responde `ok`; `https://costeo.home.tessdra.com` responde 200 con certificado válido (comodín `*.home.tessdra.com`); Uptime Kuma lo vigila. |
| AC-INF-04 | Si falta una variable de entorno requerida, el arranque falla con un mensaje claro. |
| AC-INF-05 | El hook rechaza un commit de agente sin `Co-Authored-By` y acepta uno humano sin él. |
| AC-INF-06 | En el homelab, una alerta activada envía un correo desde `alertas@home.tessdra.com` (Stalwart, SMTPS 465) que llega al buzón de `admin@home.tessdra.com` y se ve en el webmail `https://webmail.home.tessdra.com`. Con `SMTP_TLS_INSECURE` sin definir, la verificación TLS está activa. |

### Diseño y accesibilidad

| ID | Criterio |
|----|----------|
| AC-UX-01 | Todas las pantallas se usan sin desplazamiento horizontal a 360 px. |
| AC-UX-02 | Se navega con teclado y el foco es visible en todos los controles. |
| AC-UX-03 | El estado del margen y del stock se comunica con texto + icono, no solo con color. |
| AC-UX-04 | Los colores de los tokens cumplen el contraste AA. |
