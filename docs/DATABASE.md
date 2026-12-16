# Base de datos

> Modelo de datos, diccionario, reglas de integridad, migraciones y semillas. Motor: **PostgreSQL 18**. Acceso: **Prisma ORM 7** (`apps/api/prisma/schema.prisma`). Las reglas citadas (`BR-xx`) están en [BUSINESS_RULES.md](BUSINESS_RULES.md).
>
> Este documento es la fuente de verdad del modelo: si cambia `schema.prisma`, este archivo se actualiza en el mismo commit.

## 1. Convenciones

- Tablas en `snake_case` plural (`@@map`) y modelos de Prisma en `PascalCase` singular.
- Claves primarias `id` de tipo `uuid` (`@default(uuid())`).
- Dinero cobrado: `numeric(12,2)`. Costos por unidad base: `numeric(14,6)`. Costos congelados por porción y por línea (`order_lines.unit_cost`, `invoice_lines.unit_cost`, `invoice_lines.line_cost`): `numeric(14,6)` (BR-02, BR-35), para no acumular redondeo en ganancia y pérdidas (BR-38, BR-38b). Cantidades: `numeric(12,3)`. Porcentajes: `numeric(5,2)`. Nunca `float` (BR-02).
- Auditoría: `created_at` y `updated_at` en todas las tablas editables.
- Sin borrado físico de datos con historial: se usa `active boolean` (BR-45).
- Enums de PostgreSQL vía Prisma.
- El CLI de Prisma 7 se configura en `apps/api/prisma.config.ts` (schema, migraciones, semilla y URL del datasource); la URL ya no vive en `schema.prisma`.
- El cliente se genera con `pnpm --filter api prisma generate` en `apps/api/generated/prisma`, cuya ruta se importa desde `src/lib/prisma.ts` y queda fuera de git.
- Las claves foráneas usan `ON DELETE RESTRICT`: nada con historial se borra (BR-45). `orders.number` e `invoices.number` son consecutivos (`autoincrement`); `settings.id` es la fila única (`id = 1`).

## 2. Diagrama entidad-relación

```mermaid
erDiagram
  USER {
    uuid id PK
    string email UK
    string password_hash
    string full_name
    Role role
    bool active
  }
  SETTING {
    int id PK "fila única = 1"
    decimal min_margin_pct "30.00"
    bool sells_alcohol "false = comida exenta"
    decimal tax_rate_pct "7.00, solo si sells_alcohol"
    decimal css_pct "13.25"
    decimal edu_insurance_pct "1.50"
    decimal occupational_risk_pct "2.10"
    string alert_email_to
  }
  INGREDIENT {
    uuid id PK
    string name UK
    string category
    BaseUnit base_unit
    PurchaseUnit default_purchase_unit
    decimal waste_pct "default 0"
    WasteOrigin waste_origin
    string waste_reference_key "nullable"
    decimal min_stock
    bool active
  }
  PURCHASE {
    uuid id PK
    uuid ingredient_id FK
    date purchased_at
    decimal quantity
    PurchaseUnit unit
    decimal total_price
    decimal unit_cost_base "derivado al guardar"
    string supplier
    uuid created_by FK
  }
  INVENTORY_MOVEMENT {
    uuid id PK
    uuid ingredient_id FK
    MovementType type
    decimal quantity_base "con signo"
    string reason
    uuid purchase_id FK "nullable"
    uuid order_line_id FK "nullable"
    uuid created_by FK
    timestamp occurred_at
  }
  DISH {
    uuid id PK
    string name UK
    string category
    decimal sale_price "sin impuesto"
    bool active
  }
  RECIPE_ITEM {
    uuid id PK
    uuid dish_id FK
    uuid ingredient_id FK
    decimal net_quantity_base
  }
  ALERT {
    uuid id PK
    AlertType type
    uuid ingredient_id FK "nullable"
    uuid dish_id FK "nullable"
    AlertStatus status
    string message
    decimal observed_value
    decimal threshold
    timestamp triggered_at
    timestamp resolved_at
    bool email_sent
  }
  EMPLOYEE {
    uuid id PK
    string full_name
    string position
    PayType pay_type
    decimal monthly_salary "si FIJO"
    decimal hourly_rate "si POR_HORA"
    date hired_at
    date terminated_at
    bool active
  }
  WORK_LOG {
    uuid id PK
    uuid employee_id FK
    date work_date
    decimal hours
  }
  FIXED_EXPENSE {
    uuid id PK
    ExpenseCategory category
    string description
    decimal amount
    Periodicity periodicity
    date starts_on
    date ends_on
    bool active
  }
  ORDER {
    int number PK "consecutivo"
    string table_label "mesa o referencia"
    OrderStatus status
    timestamp opened_at
    timestamp closed_at
    uuid created_by FK
  }
  ORDER_LINE {
    uuid id PK
    int order_number FK
    uuid dish_id FK
    int portions
    OrderLineStatus status
    decimal unit_price "congelado al pasar a EN_COCINA"
    decimal unit_cost "congelado al pasar a EN_COCINA"
    timestamp sent_to_kitchen_at
    LossReason loss_reason "si PERDIDA"
    string loss_note
  }
  INVOICE {
    int number PK "consecutivo"
    int order_number FK
    timestamp issued_at
    decimal subtotal
    decimal tax_rate_pct
    decimal tax_amount
    decimal total
    InvoiceStatus status
    string void_reason
    uuid created_by FK
  }
  INVOICE_LINE {
    uuid id PK
    int invoice_number FK
    uuid order_line_id FK
    uuid dish_id FK
    int portions
    decimal unit_price "congelado"
    decimal unit_cost "congelado"
    decimal line_subtotal
    decimal line_cost
  }

  USER ||--o{ PURCHASE : registra
  USER ||--o{ INVOICE : emite
  INGREDIENT ||--o{ PURCHASE : tiene
  INGREDIENT ||--o{ INVENTORY_MOVEMENT : mueve
  INGREDIENT ||--o{ RECIPE_ITEM : "se usa en"
  DISH ||--o{ RECIPE_ITEM : compone
  PURCHASE ||--o| INVENTORY_MOVEMENT : genera
  USER ||--o{ ORDER : toma
  ORDER ||--|{ ORDER_LINE : contiene
  DISH ||--o{ ORDER_LINE : "se ordena en"
  ORDER_LINE ||--o{ INVENTORY_MOVEMENT : "descuenta al pasar a cocina"
  ORDER ||--o| INVOICE : "se factura en"
  INVOICE ||--|{ INVOICE_LINE : contiene
  ORDER_LINE ||--o| INVOICE_LINE : "se cobra en"
  INGREDIENT ||--o{ ALERT : "alerta de stock"
  DISH ||--o{ ALERT : "alerta de margen"
  EMPLOYEE ||--o{ WORK_LOG : registra
```

## 3. Enums

| Enum | Valores |
|------|---------|
| `Role` | `ADMIN`, `INVENTARIO`, `RRHH` (BR-41) |
| `BaseUnit` | `G`, `ML`, `U` (BR-03) |
| `PurchaseUnit` | `KG`, `G`, `L`, `ML`, `U` (BR-04) |
| `MovementType` | `ENTRADA`, `SALIDA_PREPARACION`, `SALIDA_MERMA`, `AJUSTE` (BR-20, BR-21) |
| `OrderStatus` | `ABIERTA`, `CERRADA` |
| `OrderLineStatus` | `TOMADA`, `EN_COCINA`, `FACTURADA`, `CANCELADA`, `PERDIDA` (BR-21a) |
| `LossReason` | `CLIENTE_SE_FUE`, `CAMBIO_DE_PLATO`, `NO_PAGO`, `DEVOLUCION`, `FACTURA_ANULADA`, `OTRO` (BR-21a, BR-37) |
| `AlertType` | `MARGEN_BAJO`, `STOCK_BAJO` (BR-22, BR-23) |
| `AlertStatus` | `ACTIVA`, `RESUELTA` |
| `WasteOrigin` | `REFERENCIA`, `PERSONALIZADA`, `SIN_DEFINIR` (BR-11) |
| `PayType` | `FIJO`, `POR_HORA` (BR-26) |
| `ExpenseCategory` | `ALQUILER`, `ELECTRICIDAD`, `GAS`, `AGUA`, `INTERNET`, `OTROS` (BR-30) |
| `Periodicity` | `MENSUAL`, `ANUAL` (BR-30) |
| `InvoiceStatus` | `EMITIDA`, `ANULADA` (BR-37) |

## 4. Diccionario de datos (campos con reglas)

| Tabla.campo | Regla |
|-------------|-------|
| `ingredients.waste_pct` | `NOT NULL DEFAULT 0`, `CHECK (waste_pct >= 0 AND waste_pct < 100)` (BR-09). Merma en crudo, sin pérdida por cocción. |
| `ingredients.waste_origin` | `REFERENCIA` si el valor se copió de la tabla de referencia, `PERSONALIZADA` si la cocina indicó o cambió `waste_pct`, `SIN_DEFINIR` si no hay referencia ni valor (BR-11). Un % explícito junto a una referencia válida prevalece como `PERSONALIZADA` y conserva `waste_reference_key`. La referencia `limon` no define % y exige uno explícito. |
| `ingredients.waste_reference_key` | Clave del catálogo `packages/shared/src/waste-reference.ts` ([MERMA.md](MERMA.md)); `NULL` si no se eligió. El valor se copia, no se enlaza (BR-11b). |
| `ingredients.default_purchase_unit` | Debe ser de la misma familia que `base_unit` (BR-04); se valida en Zod y en el servicio. |
| `purchases.unit_cost_base` | Se guarda al registrar: `total_price / (quantity × factor)` (BR-05), redondeado en el dominio a los 6 decimales de la columna (half-up) antes de persistir, para que el repositorio de pruebas y PostgreSQL guarden el mismo valor; si ese redondeo diera `0` la compra se rechaza con 400 (BR-05/BR-08). El costo vigente de un ingrediente es el `unit_cost_base` de su compra más reciente (`purchased_at DESC, created_at DESC`, BR-06). |
| `purchases.quantity`, `purchases.total_price` | `CHECK (quantity > 0)` y `CHECK (total_price > 0)` (BR-05): una compra a $0 no existe; lo recibido sin costo entra como `AJUSTE` con motivo. `unit_cost_base >= 0`. |
| `purchases.*` | Inmutable: no se edita ni se borra (BR-07). Para corregir, se registra un `AJUSTE` y una compra nueva. |
| `inventory_movements.quantity_base` | Positivo en `ENTRADA`; negativo en las salidas (`SALIDA_PREPARACION` se crea en la misma transacción que el paso de la línea a `EN_COCINA`); `AJUSTE` con signo libre y `reason` obligatoria. Stock = `SUM(quantity_base)` (BR-20) y **nunca < 0** (BR-21b): el servicio bloquea las filas del ingrediente (`SELECT … FOR NO KEY UPDATE`, en orden de id: serializa los movimientos del mismo ingrediente sin frenar las compras), verifica el saldo y rechaza el movimiento dentro de la misma transacción. Cada cantidad se redondea a 3 decimales half-up **antes** de sumar y comparar, y se guarda ese mismo valor; un movimiento que queda en 0 se rechaza. |
| `recipe_items` | `UNIQUE (dish_id, ingredient_id)`; `net_quantity_base > 0`. |
| `dishes.sale_price` | `CHECK (sale_price > 0)` (BR-16). Los campos costo y margen **no existen**: son derivados (BR-14). |
| `alerts` | Índice único parcial `(type, ingredient_id) WHERE status='ACTIVA'` y `(type, dish_id) WHERE status='ACTIVA'`: una alerta activa por objeto y tipo (BR-24). Se crea con SQL en la migración. `CHECK` de coherencia: `MARGEN_BAJO` exige `dish_id` e `ingredient_id` nulo, y `STOCK_BAJO` al revés. |
| `work_logs` | `UNIQUE (employee_id, work_date)`; `hours > 0 AND hours <= 24`; `work_date <= CURRENT_DATE` (BR-27). `CURRENT_DATE` usa la zona horaria de la sesión de PostgreSQL (UTC en el contenedor), mientras que la API valida contra el día de **America/Panama**: la API rechaza primero el futuro y el `CHECK` queda como red de seguridad, pero entre las 19:00 y las 24:00 de Panamá (ya es mañana en UTC) el `CHECK` es más permisivo que la API. El período laboral (ingreso a salida, BR-27) lo valida la API, no la BD. |
| `employees` | `employees_pay_type_amount`: `FIJO` ⇒ `monthly_salary NOT NULL` **y** `hourly_rate NULL`; `POR_HORA` ⇒ `hourly_rate NOT NULL` **y** `monthly_salary NULL` (migración `endurece_monto_empleado`). `employees_terminated_after_hired`: `terminated_at IS NULL OR terminated_at >= hired_at`. El monto vive en el empleado, no por mes: editar `monthly_salary` o `hourly_rate` recalcula también la planilla de los meses pasados (limitación conocida de BR-26; no hay historial de salarios). **Desactivar** (`active = false`) fija `terminated_at` en hoy (Panamá) si no tenía; **reactivar** solo la borra si es hoy o futura: una salida que ya pasó responde `400` y se registra un nuevo ingreso (BR-45). |
| `fixed_expenses` | `fixed_expenses_amount_positive`: `amount > 0`. `fixed_expenses_period`: `ends_on IS NULL OR ends_on >= starts_on`. Un gasto cuenta el mes completo si su vigencia lo toca (BR-30); anual = `amount ÷ 12` por mes vigente. Igual que el empleado, el monto y la periodicidad viven en el gasto: editarlos recalcula los meses pasados (BR-30). Desactivar fija `ends_on` en hoy (Panamá); reactivar solo la borra si es hoy o futura; si ya pasó, `400` y se registra un nuevo gasto (BR-45). |
| `order_lines.status` | Solo las transiciones de BR-21a; se validan en el dominio y con `CHECK` (`loss_reason NOT NULL` si `status='PERDIDA'`; `unit_price`/`unit_cost NOT NULL` si `status IN ('EN_COCINA','FACTURADA','PERDIDA')`). |
| `orders` | Se cierra (`CERRADA`) cuando todas sus líneas están `FACTURADA`, `CANCELADA` o `PERDIDA`. |
| `inventory_movements` (CHECK) | Signo según el tipo (`ENTRADA` > 0, salidas < 0, `AJUSTE` ≠ 0 con motivo no vacío); toda `ENTRADA` tiene `purchase_id` y toda `SALIDA_PREPARACION` tiene `order_line_id`. El stock no negativo **no** es un `CHECK` (es una suma): lo garantiza el servicio (BR-21b). |
| `invoices` (índice parcial) | `UNIQUE (order_number) WHERE status = 'EMITIDA'`: a lo sumo una factura emitida por orden; `ANULADA` exige `void_reason`. |
| `invoices.number` | Secuencia (`autoincrement`), sin huecos visibles al usuario. Una orden tiene a lo sumo una factura emitida. |
| `invoices.updated_at` | La factura solo se actualiza al anularla, así que en una `ANULADA` es el momento de la anulación (`voidedAt` en la API). |
| `orders` (bloqueo) | Toda escritura sobre una orden (agregar líneas, pasar a cocina, cancelar, perder, facturar) bloquea antes su fila con `SELECT … FOR UPDATE` y revisa el estado de las líneas dentro de la transacción; el paso a cocina lo hace dentro de la misma transacción que la `SALIDA_PREPARACION` (`recordMovements` con `withinTransaction`), después de bloquear los ingredientes. La anulación bloquea la fila de la factura. |
| `order_lines.created_at` / `invoice_lines.created_at` | Se fijan con +1 ms por línea al crearlas: conservan el orden en que se tomaron. |
| `invoice_lines.unit_price / unit_cost` | `unit_cost` y `line_cost` son `numeric(14,6)`. Se copian de la línea de orden, congelados al pasar a `EN_COCINA` (BR-35); no se recalculan nunca. |
| `settings.tax_rate_pct` | Se aplica solo si `sells_alcohol = true`; si no, la factura guarda 0 % (BR-34). |
| `settings` | Una sola fila (`CHECK (id = 1)`), creada por la semilla. `CHECK (min_margin_pct >= 0 AND min_margin_pct < 100)` (BR-18). |

## 5. Consultas importantes

- **Costo vigente por ingrediente:** `DISTINCT ON (ingredient_id) ... ORDER BY ingredient_id, purchased_at DESC, created_at DESC`. Una vista `v_ingredient_current_cost` facilita el uso desde Prisma con `$queryRaw` tipado.
- **Stock actual:** `SUM(quantity_base) GROUP BY ingredient_id`. Vista `v_ingredient_stock`.
- **Rentabilidad de un periodo:** agregación sobre `invoice_lines` ⨝ `invoices` con `status='EMITIDA'` y `issued_at` en el rango (BR-38).
- **Pérdidas de un periodo:** `order_lines` con `status='PERDIDA'` y `sent_to_kitchen_at` en el rango, agrupadas por `loss_reason` y plato (BR-38b).
- Índices: `purchases (ingredient_id, purchased_at DESC)`, `inventory_movements (ingredient_id)`, `invoices (issued_at)`, `order_lines (status, sent_to_kitchen_at)`, `work_logs (work_date)`.
- **Mejora pendiente (kardex):** el kardex ordena por `(occurred_at, created_at, id)` y calcula el saldo con una ventana sobre el historial del ingrediente. Hoy `inventory_movements (ingredient_id)` basta para un restaurante (cientos de movimientos por ingrediente); si creciera, convendría un índice `(ingredient_id, occurred_at, created_at, id)` con su migración. El desempate dentro de una transacción ya es determinista: cada fila lleva un `occurred_at` distinto (+1 ms) y no depende del UUID.

## 6. Migraciones

- Desarrollo: `pnpm --filter api prisma migrate dev --name <cambio>`. La migración generada **se commitea**.
- SQL que Prisma no expresa (índices parciales, `CHECK`, vistas) va en la misma migración, editada a mano antes del commit.
- Producción y contingencia: `prisma migrate deploy` al arrancar el contenedor.
- Nunca se edita una migración que ya llegó a `dev`; se crea una nueva.

## 7. Semillas (restaurante de ejemplo)

El restaurante ficticio **"Taberna El Olivar Demo"** (BR-46), una taberna de tapas y cocina española en Ciudad de Panamá, se define en `apps/api/src/seed/demo-data.ts` y lo aplica `seedDemo` (`apps/api/src/seed/demo.ts`). Qué crea:

- hasta 3 usuarios, uno por rol (ADMIN, INVENTARIO, RRHH); las contraseñas vienen de variables de entorno (`SEED_ADMIN_*`, `SEED_INVENTARIO_*`, `SEED_RRHH_*`, ver `.env.example`) y nunca del repo; si faltan se genera una aleatoria que el log muestra una sola vez al crear el usuario; una de menos de 8 caracteres, o de ejemplo con `NODE_ENV=production`, omite al usuario con un aviso;
- configuración (`settings`, id 1) con los valores por defecto del esquema: margen mínimo 30 %, no vende alcohol (tasa configurada 7 %), CSS 13.25 %, seguro educativo 1.50 %, riesgo profesional 2.10 %; no pisa lo que el administrador haya cambiado;
- 33 ingredientes: casi todos con la merma de referencia de [MERMA.md](MERMA.md) (`wasteReferenceKey`), dos con merma ajustada por la cocina (pechuga de pollo, 8 %, y manzana verde, 22 %, PERSONALIZADA), uno "sin definir" (limón, que se compra y usa por unidad) y uno **sin ninguna compra** (tinta de calamar);
- 64 compras en dos fechas (hace 28 y 6 días respecto de la corrida, con el precio subiendo un poco) para tener historial de precios (BR-07); pasan por `registerPurchase`, el mismo servicio de la API, así que el costo por unidad base (BR-05) y el movimiento `ENTRADA` (BR-20) salen de la misma lógica; el pulpo queda con el stock igual a su mínimo para mostrar la alerta de stock;
- alertas iniciales (BR-22, BR-23): al terminar, la semilla de PostgreSQL evalúa todos los platos y ingredientes y deja activas las que correspondan (platos bajo el margen mínimo, ingredientes en su mínimo o sin stock con mínimo 0), sin enviar correo; reejecutarla no las duplica (BR-24);
- 13 platos de tapas y cocina española (patatas bravas, pan con tomate, tortilla, croquetas, pulpo a la gallega, arroz negro…) en seis categorías (Para compartir, Con huevos, Ensaladas, Carnes, Pescados y mariscos, Arroces y pastas): **pulpo a la gallega** y **camarones al ajillo** quedan bajo el margen mínimo (mariscos de importación caros para su precio) y **arroz negro de marisco con alioli** queda con costo INCOMPLETO por la tinta de calamar, sin compras (BR-08). Las alertas iniciales son 4: 2 de margen y 2 de stock (pulpo en su mínimo y tinta de calamar sin stock con mínimo 0);
- 6 empleados (3 de salario fijo y 3 por hora) con las jornadas del mes anterior completo y del mes en curso de los de por hora (mesero, mesera y bartender; hasta ayer, sin lunes; BR-27) y 6 gastos fijos (alquiler de zona turística, electricidad, gas, agua e internet, más uno anual (puestos de una taberna: jefa de cocina, cocinero, anfitriona y caja, meseros y bartender).

- ventas ficticias (`apps/api/src/seed/sales.ts`, `seedDemoSales`): del primer día del mes anterior hasta ayer (sin lunes), 14 a 20 órdenes por día con 1 a 3 platos y 1 a 4 porciones cada uno, del menú (todos menos el pulpo, que no se repone, y el arroz negro, con costo incompleto); algunas con una línea cancelada, unas pocas con una línea perdida (`CLIENTE_SE_FUE`) y unas pocas facturas anuladas (`FACTURA_ANULADA`). Más dos órdenes abiertas de hoy: una `TOMADA` y otra `EN_COCINA`. Salen por los mismos servicios que la API (tomar, pasar a cocina con su `SALIDA_PREPARACION`, facturar, anular) con el reloj fijado en el momento de cada venta, así el inventario y los valores congelados (BR-35) quedan coherentes; es determinista (sin azar) y **solo corre sobre una base sin órdenes**: reejecutar la semilla, o sembrar sobre una base con órdenes, no agrega nada. Si falla, el arranque avisa y sigue (las ventas son adorno de la demo). Corre antes de las alertas iniciales, que no cambian (el stock de papa, pollo y lomo queda por encima de su mínimo).

**Idempotencia y reanudación.** Cada elemento se busca por su clave natural (correo, nombre del ingrediente o del plato, nombre del empleado, descripción del gasto, empleado + día) y solo se crea si falta. Las compras se comparan por cantidad, unidad y precio (no por fecha, que cambia con el día de la corrida) y solo se registran las que faltan; un plato con receta conserva su receta y su precio, y uno sin líneas (corrida interrumpida) recibe su receta. Correrla dos veces no duplica nada y una corrida interrumpida se completa en la siguiente. Las compras no tienen clave natural única: arranca una sola réplica.

**Cómo se ejecuta.**

| Dónde | Cómo |
|-------|------|
| Desarrollo | `pnpm --filter api db:seed` (`prisma/seed.ts`, usa tu `.env`); `db:create-admin` crea solo el ADMIN |
| Contenedor | Automático al arrancar con `SEED_DEMO=true` (`docker/entrypoint.sh` → `dist/bootstrap.js`); sin esa variable solo se asegura el ADMIN |
