# Reglas de negocio

> Cómo opera la cocina y el negocio que la app modela. Son **restricciones**: ningún agente ni desarrollador puede ignorarlas, cambiarlas o "simplificarlas" sin aprobación de Jorge. Si una tarea choca con una regla, se detiene y se avisa al coordinador.
>
> Cada regla tiene un ID estable (`BR-xx`) que se cita en código, pruebas ([TESTS.md](TESTS.md)) y criterios ([ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md)).
>
> **Estado de cada regla:** ✅ decidida · 🟠 propuesta, validar con Jorge · ⏳ pendiente de investigación.

---

## 1. Dinero y redondeo

| ID | Regla | Estado |
|----|-------|--------|
| **BR-01** | La moneda es el **dólar estadounidense (USD)**, formato `es-PA` (`$1,234.56`). | ✅ |
| **BR-02** | Los cálculos se hacen con **decimales exactos** (`Prisma.Decimal` / `decimal.js`), nunca con `number` de punto flotante. Se redondea **solo al mostrar**: 2 decimales para montos, 4 para costos por unidad base (g, ml, u), 1 decimal para porcentajes. Redondeo *half-up*. | ✅ |

## 2. Unidades de medida

| ID | Regla | Estado |
|----|-------|--------|
| **BR-03** | Sistema métrico. Cada ingrediente tiene una **unidad base**: `g` (sólidos), `ml` (líquidos) o `u` (piezas). Las recetas y el inventario siempre se expresan en la unidad base. | ✅ |
| **BR-04** | Unidades de compra permitidas y su factor a la unidad base: `kg → g ×1000`, `g → g ×1`, `L → ml ×1000`, `ml → ml ×1`, `u → u ×1`. No se permite mezclar familias (no se compra en `L` un ingrediente con base `g`). | ✅ |
| **BR-05** | **Costo por unidad base** = precio pagado ÷ (cantidad comprada × factor). Ej.: 1 kg de carne a $9.50 → $0.0095/g. El **precio pagado debe ser mayor que 0** y la cantidad también: una compra a $0 haría pasar un ingrediente por "costo completo" sin serlo (BR-08). Lo recibido sin costo (regalo, muestra) entra como `AJUSTE` de inventario con motivo, no como compra. | ✅ |

## 3. Precio de los ingredientes

| ID | Regla | Estado |
|----|-------|--------|
| **BR-06** | El costo vigente de un ingrediente es el del **último precio de compra registrado** (por fecha de compra; si hay empate, la última registrada). No se usa promedio ponderado. | ✅ |
| **BR-07** | Los precios anteriores **nunca se borran**: quedan en el historial de compras para auditoría y gráficas de evolución. | ✅ |
| **BR-08** | Un ingrediente **sin ningún precio registrado** no tiene costo. Los platos que lo usan muestran su costo como **"incompleto"** e indican qué falta; nunca se muestra un número que trate ese ingrediente como $0. | ✅ |

## 4. Merma (rendimiento)

| ID | Regla | Estado |
|----|-------|--------|
| **BR-09** | Cada ingrediente tiene un **porcentaje de merma** configurable, `0 ≤ merma < 100`. Es la **merma de limpieza o preparación en crudo**: lo que se descarta entre el peso bruto comprado y el peso neto que entra a la receta (cáscaras, semillas, tallos, huesos, piel, vísceras, recortes). **No incluye la pérdida por cocción.** Fórmula de referencia: merma % = (peso bruto − peso neto) ÷ peso bruto × 100. | ✅ |
| **BR-10** | **Costo efectivo por unidad base** = costo por unidad base ÷ (1 − merma/100). Ej.: cebolla $0.0012/g con 10 % de merma → $0.001333/g. | ✅ |
| **BR-11** | **Valores por defecto de referencia.** La app trae una tabla de merma de referencia por tipo de ingrediente ([MERMA.md](MERMA.md)), con valores aproximados tomados de tablas de rendimiento publicadas y estimaciones. Al crear un ingrediente se puede elegir su tipo de referencia: la merma se **prellena** con ese valor (origen `REFERENCIA`). La cocina puede cambiarla en cualquier momento (origen `PERSONALIZADA`). Si no se elige referencia ni se indica un valor, la merma es **0 %** y el ingrediente se marca **"merma sin definir"** (origen `SIN_DEFINIR`) para que sea visible. | ✅ |
| **BR-11b** | El valor de referencia **se copia** al ingrediente al crearlo o al elegir la referencia. Cambiar la tabla de referencia después **no altera** los ingredientes existentes. La interfaz siempre muestra el origen del valor ("referencia", "ajustada por la cocina" o "sin definir"). | ✅ |

## 5. Recetas y costo del plato

| ID | Regla | Estado |
|----|-------|--------|
| **BR-12** | Un **plato** tiene una receta: lista de ingredientes con su **cantidad neta en crudo y ya limpia** (peso neto, coherente con BR-09) en unidad base, para **una porción**. Un plato sin ingredientes no puede activarse para la venta. | ✅ |
| **BR-13** | **Costo de una línea** = cantidad neta × costo efectivo por unidad base (BR-10). **Costo del plato** = suma de sus líneas. | ✅ |
| **BR-14** | El costo del plato es un **valor derivado**: se calcula con los precios vigentes cada vez que se consulta. No se guarda como dato editable, así que nunca queda desactualizado. | ✅ |
| **BR-15** | Cuando cambia el precio de un ingrediente, su merma o una receta, **todos los platos afectados** quedan recalculados de inmediato y se reevalúan sus alertas de margen (BR-22). | ✅ |

## 6. Precio de venta y margen

| ID | Regla | Estado |
|----|-------|--------|
| **BR-16** | Cada plato tiene un **precio de venta sin impuesto**, mayor que 0. Todos los márgenes se calculan **sin impuesto**. | ✅ |
| **BR-17** | **Ganancia bruta del plato** = precio de venta − costo del plato. **Margen (%)** = ganancia bruta ÷ precio de venta × 100. (Margen sobre precio, no *markup* sobre costo). Puede ser negativo. | ✅ |
| **BR-18** | Existe un **margen mínimo** global configurable por el administrador; por defecto **30 %**. Debe estar en el rango **0 ≤ margen mínimo < 100 %**: con 100 % o más el precio sugerido (BR-19) no tiene solución. | ✅ |
| **BR-19** | **Precio sugerido** (ayuda, no obligatorio) = costo ÷ (1 − margen mínimo/100). | ✅ |

## 7. Inventario

| ID | Regla | Estado |
|----|-------|--------|
| **BR-20** | El stock se lleva en unidad base y se mueve **solo mediante movimientos**: `ENTRADA` (compra; registra precio, BR-06), `SALIDA_PREPARACION` (automática cuando una línea de orden pasa a **En cocina**, BR-21), `SALIDA_MERMA` (desperdicio o daño) y `AJUSTE` (conteo físico, con motivo obligatorio). El stock actual es la suma de movimientos; no se edita a mano. | ✅ |
| **BR-21** | **Momento de la salida: al pasar a "En cocina".** Los ingredientes de un plato salen del inventario cuando su línea de orden pasa a **En cocina**, es decir, cuando la comanda entra a preparación. Es el punto sin retorno: una vez que se empieza a preparar, la comida no puede volver al inventario, y al salir de cocina no puede venderse legalmente a otro cliente aunque pida el mismo plato. Antes de ese momento (orden solo tomada) no hay salida. Facturar **no** mueve inventario. Cantidad que sale por cada línea de la receta: **cantidad neta ÷ (1 − merma/100) × porciones** (consumo bruto, coherente con BR-10). | ✅ |
| **BR-21a** | **Ciclo de una línea de orden:** `TOMADA` → `EN_COCINA` → `FACTURADA`. Desde `TOMADA` puede pasar a `CANCELADA` (el cliente se fue o cambió de plato antes de prepararlo): no hay movimiento de inventario y los ingredientes siguen disponibles. Desde `EN_COCINA` solo puede pasar a `FACTURADA` o a `PERDIDA`, con motivo obligatorio (el cliente se fue, cambió de plato, no pagó o *dine and dash*, devolución). Una línea `PERDIDA` **no** devuelve inventario. No hay otras transiciones. | ✅ |
| **BR-21b** | **El stock nunca puede ser negativo:** de un ingrediente se tiene o no se tiene. Si al pasar una línea a "En cocina" algún ingrediente no alcanza para el consumo bruto (BR-21), el paso **se rechaza** completo (ninguna línea de esa solicitud cambia de estado) y se informa qué ingrediente falta y cuánto. Lo mismo vale para `SALIDA_MERMA` y `AJUSTE`: ningún movimiento puede dejar el stock por debajo de 0. Evitar quedarse corto es tarea de la planificación de compras, que está fuera del alcance; la app ayuda con las alertas de stock bajo (BR-23). | ✅ |

## 8. Alertas

| ID | Regla | Estado |
|----|-------|--------|
| **BR-22** | **Alerta de margen:** se activa cuando el margen de un plato activo queda por debajo del margen mínimo (BR-18). Se resuelve sola cuando el margen vuelve a estar igual o por encima. | ✅ |
| **BR-23** | **Alerta de stock:** se activa cuando el stock de un ingrediente queda **igual o por debajo de su stock mínimo**. Se resuelve sola cuando el stock vuelve a superar el mínimo. | ✅ |
| **BR-24** | Solo puede haber **una alerta activa por objeto y tipo** (no se duplica mientras siga activa). Las alertas resueltas quedan en el historial. | ✅ |
| **BR-25** | Al activarse una alerta se envía un **correo** al administrador (SMTP: Stalwart en el homelab, remitente `alertas@home.tessdra.com`, destino configurable, por defecto `admin@home.tessdra.com`; Mailpit solo en la contingencia local con `docker compose`). Si el correo falla, la operación no se bloquea: la alerta queda visible en la app y el fallo se registra. | ✅ |

## 9. Personal

| ID | Regla | Estado |
|----|-------|--------|
| **BR-26** | Un empleado es **de salario fijo** (monto mensual) o **por hora** (tarifa × horas registradas en el mes). El tipo de pago no se cambia después de crear al empleado: si cambia, se desactiva y se crea de nuevo, para no alterar los meses pasados. A un empleado de salario fijo no se le registran horas (`400`): no cuentan para su pago. **Limitación conocida:** no se guarda historial de montos, así que editar el salario o la tarifa recalcula también los meses pasados; la pantalla lo avisa al editar (historial de vigencias, mejora futura). | ✅ |
| **BR-27** | Las horas se registran por día trabajado; una jornada no puede superar 24 h ni registrarse en el futuro. Se aceptan horas de cualquier día dentro del período laboral (de la fecha de ingreso a la de salida, inclusive), aunque el empleado ya esté desactivado, para poder anotar tarde las últimas jornadas; un día fuera de ese período → `400`. Por lo mismo, cambiar la fecha de ingreso o de salida se rechaza con `400` si deja jornadas fuera del nuevo período. | ✅ |
| **BR-28** | **Costo de personal del mes** = Σ salarios fijos **prorrateados** + Σ (horas del mes × tarifa) de los empleados por hora. Prorrateo: salario mensual × días activos en el mes ÷ días del mes (cuenta desde la fecha de ingreso y hasta la de salida, ambas incluidas). | ✅ |
| **BR-29** | Se admiten **cargas patronales**, configurables por separado y aplicadas sobre la planilla del mes (BR-28): **CSS 13.25 %**, **seguro educativo 1.50 %** y **riesgo profesional 2.10 %** (por defecto; 16.85 % en total). Son valores de referencia tomados de tasas vigentes o rangos estándar del rubro, para la demo; no representan una actividad comercial real ni son asesoría legal. | ✅ |

## 10. Gastos fijos

| ID | Regla | Estado |
|----|-------|--------|
| **BR-30** | Un gasto fijo tiene categoría (alquiler, electricidad, gas, agua, internet, otros), monto, periodicidad **mensual** o **anual** y fecha de inicio (y de fin opcional). Un gasto anual se prorratea en 12 meses. Un gasto cuenta el mes completo si su vigencia toca algún día de ese mes (no se prorratea por días). Editar el monto o la periodicidad recalcula también los meses pasados (misma limitación que en BR-26; la pantalla lo avisa). | ✅ |

## 11. Costo operativo

| ID | Regla | Estado |
|----|-------|--------|
| **BR-31** | **Costo operativo del mes** = **ingredientes consumidos** + **personal** (BR-28/29) + **gastos fijos** (BR-30), mostrado desglosado. | ✅ |
| **BR-32** | **Ingredientes consumidos del mes** = Σ, sobre las ventas del mes, de porciones × costo del plato *congelado al momento de la venta* (BR-35). Las compras del mes se muestran aparte como dato informativo, no como costo. | ✅ |
| **BR-33** | Los costos indirectos (personal y gastos fijos) **no se reparten por plato**. El costo del plato y su margen solo incluyen ingredientes (BR-13, BR-17); el costo operativo se muestra a nivel del restaurante (BR-31). Decisión tomada por simplicidad. | ✅ |

## 12. Órdenes y facturación simulada (ventas)

| ID | Regla | Estado |
|----|-------|--------|
| **BR-34** | La factura simulada se emite **desde una orden**, con sus líneas `EN_COCINA` (no se factura mientras quede alguna línea `TOMADA`: hay que enviarla a cocina o cancelarla; cada orden tiene una sola factura emitida y queda cerrada; decisión del coordinador, pendiente de ratificar por Jorge), y tiene número consecutivo, fecha, líneas (plato, porciones, precio unitario sin impuesto), subtotal, impuesto y total. Lleva la leyenda **"Documento simulado, sin valor fiscal"**. **Impuesto configurable:** la comida está **exenta** mientras el establecimiento no venda bebidas alcohólicas (`vende_alcohol = no`, impuesto 0 %). Si vende bebidas alcohólicas, se aplica la tasa configurada, por defecto **7 % (ITBMS)**. La factura guarda la tasa aplicada. | ✅ |
| **BR-35** | Cada línea de orden **congela** el precio y el costo del plato **al pasar a "En cocina"** (el momento del consumo, BR-21), y la factura usa esos valores. Así los reportes históricos no cambian cuando cambian los precios. | ✅ |
| **BR-36** | Solo se pueden ordenar, y por tanto enviar a cocina y facturar, platos **activos con costo completo** (BR-08). Se valida al tomar la orden y al pasar a cocina; una vez en cocina el precio y el costo quedan congelados, así que desactivar el plato después **no impide facturar** lo ya servido (decisión del coordinador, pendiente de ratificar por Jorge). | ✅ |
| **BR-37** | Una factura no se borra ni se edita: se **anula**, con motivo. Anularla **no** devuelve inventario, porque la comida ya salió de cocina: sus líneas pasan a `PERDIDA` con el motivo de la anulación, y la factura queda fuera de los reportes de ventas. | ✅ |

## 13. Rentabilidad y reportes

| ID | Regla | Estado |
|----|-------|--------|
| **BR-38** | Para un periodo, por plato: porciones vendidas, ingreso (sin impuesto), costo (congelado), **ganancia total** = ingreso − costo, y margen %. Cuentan solo las líneas `FACTURADA`; las facturas anuladas no cuentan. | ✅ |
| **BR-38b** | **Pérdidas del periodo:** Σ de porciones × costo congelado de las líneas `PERDIDA`, agrupado por motivo y por plato. Se muestra en el dashboard y en los reportes como dato aparte; no forma parte del costo operativo (BR-32). | ✅ |
| **BR-39** | "**Más rentables**" y "**menos rentables**" se ordenan por **ganancia total** del periodo; el margen % se muestra como dato secundario. | ✅ |
| **BR-40** | Los reportes se exportan a **Excel (.xlsx)** y **PDF** con los mismos números que muestra la pantalla. | ✅ |

## 14. Usuarios y permisos

| ID | Regla | Estado |
|----|-------|--------|
| **BR-41** | Roles: **ADMIN** (dueño/administrador), **INVENTARIO** (cocina e inventario) y **RRHH**. Un usuario tiene un solo rol. | ✅ |
| **BR-42** | Matriz de permisos (L = leer, E = crear/editar): | ✅ |

| Módulo | ADMIN | INVENTARIO | RRHH |
|--------|:-----:|:----------:|:----:|
| Usuarios y configuración (margen mínimo, venta de alcohol e impuesto, cargas) | E | — | — |
| Ingredientes, compras, inventario | E | E | — |
| Recetas y platos (cantidades) | E | E | — |
| Costo de platos (costo por plato y estado del costeo) | E | L | — |
| Precio de venta, margen y ganancia bruta de platos | E | — | — |
| Empleados, salarios y horas | E | — | E |
| Gastos fijos | E | — | — |
| Órdenes: tomar y cancelar (`TOMADA`) | E | — | — |
| Cocina: pasar a "En cocina" y marcar pérdida | E | E | — |
| Facturación simulada y anulación | E | — | — |
| Dashboard, rentabilidad y exportación | E | — | — |
| Alertas | L | L (solo stock) | — |

| ID | Regla | Estado |
|----|-------|--------|
| **BR-43** | La autorización se valida **en la API** en cada endpoint; ocultar botones en la interfaz no cuenta como control. | ✅ |
| **BR-44** | Las contraseñas se guardan con hash (argon2 o bcrypt); nunca en texto plano ni en logs. | ✅ |

## 15. Integridad de datos

| ID | Regla | Estado |
|----|-------|--------|
| **BR-45** | Un ingrediente usado en alguna receta o con movimientos no se elimina: se **desactiva**. Lo mismo un plato con ventas y un empleado con horas. Los usuarios tampoco se borran: se desactivan; un ADMIN **no puede desactivarse ni quitarse el rol ADMIN a sí mismo** (`409`), para que el sistema nunca quede sin administrador por accidente. Un ingrediente **desactivado** no recibe compras: `POST /ingredients/:id/purchases` responde `409` y hay que reactivarlo antes. Al desactivar un empleado o un gasto fijo sin fecha de salida o de fin, se fija en hoy. **Reactivarlo** solo deshace una desactivación cuya fecha de salida o de fin es hoy o futura; si ya pasó, `400`: se registra un nuevo ingreso o un nuevo gasto, para no volver a cobrar los meses intermedios. | ✅ |
| **BR-46** | Las demos y semillas usan un **restaurante ficticio**; nunca datos reales de personas ni de negocios. | ✅ |

---

## Incertidumbres

| # | Tema | Decisión | Estado |
|---|------|----------|--------|
| 1 | Unidades kg/g, L/ml | BR-03 a BR-05 | ✅ |
| 2 | Merma | BR-09 a BR-11b: configurable por ingrediente, con valores por defecto de una tabla de referencia ([MERMA.md](MERMA.md)); solo merma en crudo, sin pérdida por cocción | ✅ (valores aproximados; cada cocina los afina con su prueba de rendimiento) |
| 3 | Último precio o promedio | Último precio (BR-06) | ✅ |
| 4 | Reparto de costos indirectos por plato | No se reparten, por simplicidad: el costo operativo queda a nivel del restaurante (BR-33) | ✅ |
| 5 | Registro de ventas | Órdenes con ciclo de vida y facturación simulada (BR-21a, BR-34 a BR-37) | ✅ |
| 6 | Momento de la salida de inventario y stock negativo | La salida ocurre al pasar a "En cocina" (BR-21, BR-21a); el stock nunca queda negativo: el paso se rechaza si no alcanza (BR-21b). Las pérdidas se reportan aparte del costo operativo (BR-38b) | ✅ |
| 7 | Impuesto, cargas patronales, prorrateo de salarios | Exento salvo que se venda alcohol (7 %); CSS 13.25 % + seguro educativo 1.50 % + riesgo profesional 2.10 %; prorrateo por días (BR-28, BR-29, BR-34) | ✅ |
| 8 | Criterio de ranking de rentabilidad | BR-39 (ganancia total) | ✅ |

> Cambiar una regla 🟠 a ✅ (o modificar cualquiera) lo decide Jorge; el coordinador actualiza este archivo y deja constancia en [AI_LOG.md](AI_LOG.md).
