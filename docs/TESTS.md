# Pruebas automatizadas

> Estrategia, cómo ejecutar las pruebas y la matriz que conecta cada prueba con su criterio ([ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md)) y su regla ([BUSINESS_RULES.md](BUSINESS_RULES.md)). Cada tarea que agrega pruebas actualiza la matriz en el mismo commit.

## 1. Estrategia: verificación proporcional al riesgo

| Riesgo | Qué cubre | Tipo de prueba | Herramienta |
|--------|-----------|----------------|-------------|
| **Alto** | Motor de costos, merma, margen, conversión de unidades, costo operativo, consumo de inventario, evaluación de alertas | **Unitarias** sobre `apps/api/src/domain` (funciones puras, sin BD). Casos de referencia calculados a mano + casos borde. Cobertura ≥ 90 %. | Vitest |
| **Medio** | Endpoints, autorización por rol, transacciones (compra + movimiento, paso a cocina + inventario), alertas + correo, reportes y exportación | **Integración** de la API contra un PostgreSQL de pruebas real | Vitest + Supertest |
| **Bajo** | Pantallas y formularios | Revisión manual con el checklist de [DESIGN.md](DESIGN.md) + humo opcional | Playwright (opcional) |

**Reglas:**

- El nombre de cada prueba de reglas de negocio empieza con su ID: `it("BR-10 aplica la merma al costo efectivo", …)`.
- Los montos se comparan como strings decimales (`expect(cost.toFixed(2)).toBe("2.64")`), nunca con `toBeCloseTo` sobre floats.
- Las pruebas de integración usan una base aislada (`DATABASE_URL` de pruebas con sufijo por worktree), con migraciones aplicadas y datos sembrados por caso. Se limpian entre archivos.
- El correo se verifica con un transporte en memoria de Nodemailer (`jsonTransport`) o un *spy* del notificador.

## 2. Cómo ejecutar

> Disponibles desde el scaffold (S0). Los scripts `test:unit` y `test:int` se agregan cuando existan pruebas que los necesiten.

```bash
pnpm test                    # todo el monorepo
pnpm --filter api test       # solo la API
pnpm --filter api test:coverage  # cobertura v8 con umbral 90 % en src/domain
```

Postgres para las pruebas de integración en local:

```bash
docker compose up -d db      # o: podman compose up -d db
```

Desde la tarea `esquema-bd`, las pruebas de integración requieren además el cliente Prisma generado: los scripts `dev`, `test`, `test:coverage`, `db:seed` y `typecheck` de la API ya corren `prisma generate` antes de arrancar.

### Pruebas de la API sin base de datos

`createApp(env, deps)` recibe los repositorios de datos (`AppDeps`: `users`, `settings`, `ingredients`, `dishes`, `inventory`, `employees`, `fixedExpenses`, `clock`; todos obligatorios). Las pruebas `test/*.int.test.ts` de autenticación, usuarios, configuración y permisos inyectan los repositorios en memoria de `test/helpers/memory.ts` (`buildTestApp()`), así que corren sin PostgreSQL ni Docker; el hash argon2 y los JWT son los reales. Los repositorios con Prisma (`createPrismaDeps`) se ejercitan contra un PostgreSQL real en `test/ingredients.db.test.ts` (IT-DB-02) `test/dishes.db.test.ts` (IT-DB-03) y `test/inventory.db.test.ts` (IT-DB-05): la suite corre solo cuando `DATABASE_URL` apunta a una BD alcanzable (en el CI hay un PostgreSQL 18 con las migraciones aplicadas) y se omite sola en local sin BD.

**Agregar un módulo a IT-AUTH-02:** añade una fila por endpoint a `PROTECTED_ENDPOINTS` en `apps/api/test/helpers/endpoints.ts` (método, ruta, módulo de `PERMISSION_MATRIX` y `read`/`write`) y quita el módulo de `PENDING_MODULES`; la prueba recorre los tres roles y exige `403` donde BR-42 lo niega.

El CI usa un `services: postgres:18` y se define en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (AC-INF-02). Corre en cada push a `dev` y en cada pull request hacia `main` o `dev`, sobre `ubuntu-latest`, con Node 24 y la versión de pnpm del `packageManager`: instala con `--frozen-lockfile` y luego ejecuta, en este orden, `prisma generate`, `pnpm lint`, `pnpm typecheck`, `prisma migrate deploy` (valida que la migración inicial se aplica en un PostgreSQL 18 limpio), `pnpm test`, la cobertura del dominio y `pnpm build`.

Además hay un job `contenedor` que construye la imagen del `Dockerfile`, valida el compose, la arranca contra el PostgreSQL del runner (con `--add-host=host.docker.internal:host-gateway`, porque el runner no resuelve ese nombre), comprueba que responde en `/api/v1/health`, que carga `argon2` y que corre como usuario no root (MV-INF-04).

## 3. Matriz de trazabilidad

Estado: ⬜ por escribir · ✅ pasando · ❌ fallando.

### Unitarias (dominio)

| ID prueba | Archivo | Verifica | Criterio | Regla | Estado |
|-----------|---------|----------|----------|-------|--------|
| UT-COST-01 | `domain/costing/units.test.ts` | Factores de conversión y rechazo entre familias | AC-S1-01 | BR-04 | ✅ |
| UT-COST-02 | `domain/costing/unit-cost.test.ts` | Costo por unidad base desde la compra; rechaza cantidad o precio pagado en 0 | AC-S1-02 | BR-05 | ✅ |
| UT-COST-03 | `domain/costing/current-price.test.ts` | Selección del último precio con desempate | AC-S1-03 | BR-06 | ✅ |
| UT-COST-04 | `domain/costing/waste.test.ts` | Costo efectivo con merma | AC-S1-04 | BR-10 | ✅ |
| UT-COST-08 | `domain/costing/waste-reference.test.ts` · `packages/shared/src/waste-reference.test.ts` | Catálogo válido (0 ≤ % < 100 con hasta 2 decimales, claves únicas, coincide con MERMA.md), validación Zod del % explícito, errores tipados BR-11 (incluida la referencia de otra unidad base) y reglas de origen REFERENCIA / PERSONALIZADA / SIN_DEFINIR | AC-S1-04 | BR-09, BR-11, BR-11b | ✅ |
| UT-AUTH-01 | `packages/shared/src/permissions.test.ts` | Matriz BR-42 completa (12 filas × 3 roles, leer y escribir; `dish_cost` y `sale_pricing` separados: INVENTARIO lee el costo pero no el precio) y helper `redactSalePricing`: INVENTARIO y RRHH no reciben `salePrice`, `margin` ni `grossProfit` (se aplicará en los endpoints de platos) | AC-AUTH-03, 04 | BR-41, BR-42 | ✅ |
| UT-AUTH-02 | `packages/shared/src/settings.test.ts` | Esquemas Zod de configuración y usuarios: margen 0 ≤ x < 100, porcentajes como string, correo normalizado | AC-AUTH-05 | BR-02, BR-18, BR-29, BR-34 | ✅ |
| UT-COST-09 | `domain/costing/decimal.test.ts` | Constructor Decimal aislado de cambios globales y redondeo half-up de dinero y porcentajes negativos al serializar; costo unitario guardado a 6 decimales (rechaza el que redondee a 0, BR-05) y origen `input`/`stored` de los errores para el 400/500 de la capa HTTP | AC-S1-06 | BR-02, BR-05 | ✅ |
| UT-COST-05 | `domain/costing/dish-cost.test.ts` | Suma de líneas, caso de referencia $2.64 | AC-S1-05, O1 | BR-13 | ✅ |
| UT-COST-06 | `domain/costing/margin.test.ts` | Margen, margen negativo, precio sugerido | AC-S1-06 | BR-17, BR-19 | ✅ |
| UT-COST-07 | `domain/costing/dish-cost.test.ts` | Costo incompleto cuando falta un precio | AC-S1-07 | BR-08 | ✅ |
| UT-INV-01 | `domain/costing/consumption.test.ts` | Consumo bruto por porciones al pasar a cocina | AC-S4-03 | BR-21 | ✅ |
| UT-INV-02 | `packages/shared/src/inventory.test.ts` | Esquemas Zod del inventario: ajuste con motivo y signo, merma en positivo, cantidad en texto decimal, tipos automáticos rechazados y filtros del listado | AC-S2-02 | BR-02, BR-20 | ✅ |
| UT-INV-03 | `test/inventory-movements.test.ts` | Normalización de movimientos: redondeo half-up a 3 decimales (también negativos), rechazo de lo que queda en 0, signo por tipo (misma regla que los `CHECK`), motivo del ajuste y línea de orden de la preparación | AC-S2-08 | BR-02, BR-20, BR-21, BR-21b | ✅ |
| UT-ORD-01 | `domain/orders/transitions.test.ts` | Máquina de estados de la línea de orden: transiciones válidas e inválidas, motivo obligatorio en pérdida | AC-S4-09 | BR-21a | ⬜ |
| UT-ORD-02 | `domain/orders/losses.test.ts` | Suma de pérdidas por motivo y plato | AC-S4-10 | BR-38b | ⬜ |
| UT-ALR-01 | `domain/alerts/evaluate.test.ts` | Activar y resolver la alerta de margen | AC-S2-04, O4 | BR-22 | ⬜ |
| UT-ALR-02 | `domain/alerts/evaluate.test.ts` | Activar y resolver la alerta de stock (≤ mínimo) | AC-S2-03, O4 | BR-23 | ⬜ |
| UT-OPX-01 | `domain/opex/payroll.test.ts` | Salario fijo prorrateado por días, por hora, cargas 13.25 + 1.50 + 2.10 % | AC-S3-02 | BR-28, BR-29 | ✅ |
| UT-OPX-02 | `domain/opex/fixed-expenses.test.ts` | Mensual, anual/12, fuera de vigencia | AC-S3-03 | BR-30 | ✅ |
| UT-OPX-03 | `domain/opex/operating-cost.test.ts` | Suma y desglose porcentual | AC-S3-04, O3 | BR-31, BR-32 | ⬜ |
| UT-FAC-01 | `domain/invoicing/totals.test.ts` | Subtotal, impuesto (exento sin alcohol, 7 % con alcohol), total | AC-S4-01 | BR-34 | ⬜ |

### Integración (API)

| ID prueba | Archivo | Verifica | Criterio | Regla | Estado |
|-----------|---------|----------|----------|-------|--------|
| IT-AUTH-01 | `test/auth.int.test.ts` | Login válido e inválido (401 genérico idéntico para correo inexistente, contraseña errónea e inactivo), `/auth/me`, token ausente, manipulado, vencido o de otro secreto, usuario desactivado | AC-AUTH-01, 02 | BR-44, BR-45 | ✅ |
| IT-AUTH-02 | `test/permissions.int.test.ts` | Matriz de roles parametrizada (403) sobre `test/helpers/endpoints.ts`; sin token → 401. Esperados en la tabla literal `test/helpers/expected-permissions.ts` (independiente de `hasPermission`), con `/auth/me` para los 3 roles | AC-AUTH-02, 03 | BR-42, BR-43 | ✅ |
| IT-AUTH-03 | `test/users.int.test.ts`, `test/settings.int.test.ts`, `test/bootstrap.test.ts` | CRUD de usuarios (hash argon2, 409 por correo repetido, desactivar sin borrar), validación de `/settings` (margen < 100, porcentajes como string) | AC-AUTH-05 | BR-02, BR-18, BR-29, BR-34, BR-41, BR-44, BR-45 | ✅ |
| IT-S1-01 | `test/dishes.int.test.ts` | Platos y recetas con repositorios en memoria: costo exacto (carne 250 g a $0.0095/g con 10 % de merma → $2.64), desglose por línea, margen con negativos, precio sugerido con el margen mínimo de settings, costo `INCOMPLETO` con `missing` (ingrediente sin precio o plato sin receta), `PUT /recipe` (reemplazo, cantidad 0, ingrediente repetido, inexistente, unidad equivocada, desactivado → 409; una receta rechazada no escribe nada), precio > 0, nombre repetido, activar sin receta → 422, lista paginada ordenada por margen con `belowMinMargin`, INVENTARIO sin `salePrice`/`margin`/`grossProfit`/`suggestedPrice` y RRHH 403, `GET /dishes/:id` < 300 ms | O1, AC-S1-05, 06, 07, 10, AC-AUTH-04 | BR-08, BR-12, BR-13, BR-16, BR-17, BR-19, BR-42, BR-45 | ✅ |
| IT-S1-02 | `test/recalc.int.test.ts` | Una compra nueva cambia el costo de N platos activos y la respuesta los informa en `affectedDishes` (los inactivos y los que no usan el ingrediente no aparecen); cambiar la merma lo informa en el `PATCH`; el nombre o el stock mínimo no; la primera compra completa un costo `INCOMPLETO`; una compra anterior no cambia el vigente; INVENTARIO recibe los platos sin precio; un suscriptor externo (`alertas`) se compone con el de platos | O2, AC-S1-08 | BR-06, BR-08, BR-14, BR-15 | ✅ |
| IT-S1-03 | `test/ingredients.int.test.ts` | Borrar un ingrediente en uso (receta o movimientos) → `409`; sin uso → `204`; desactivar como alternativa | AC-S1-09 | BR-45 | ✅ |
| IT-S1-04 | `test/ingredients.int.test.ts` | CRUD y detalle de ingredientes con costo vigente, stock, merma con origen y banderas; catálogo `/waste-references`; `409` por nombre repetido; unidad de compra de otra familia → `400`; `wastePct` con máximo 2 decimales (`99.99`) y referencia de otra unidad base → `400`; hooks `IngredientEvents` (punto de extensión O2) | AC-S1-04 | BR-02, BR-03, BR-04, BR-08, BR-09, BR-11, BR-11b, BR-23 | ✅ |
| IT-S1-05 | `test/ingredients.int.test.ts` | Compra: `unitCostBase` exacto, guardado redondeado a los 6 decimales de `numeric(14,6)`; cantidad o precio en 0 → `400` con la regla citada; costo que redondearía a 0 → `400` (BR-05); unidad incompatible → `400`; cantidad en unidad base que desborda `numeric(12,3)` → `400` con el campo indicado; costo vigente por fecha con desempate por registro; `ENTRADA` en la misma transacción y stock = Σ movimientos | AC-S1-01, AC-S1-02, AC-S1-03, AC-S2-01 (solo la ENTRADA de la compra) | BR-02, BR-04, BR-05, BR-06, BR-07, BR-08, BR-10, BR-20 | ✅ |
| IT-S1-06 | `test/ingredients.int.test.ts` | Compra de un ingrediente desactivado → `409 CONFLICT` con mensaje que pide reactivarlo, sin compra ni `ENTRADA`; tras `PATCH { active: true }` la misma compra responde `201`; un ingrediente inexistente sigue dando `404` | AC-S1-11 | BR-45 | ✅ |
| IT-S2-01 | `test/inventory.int.test.ts` | Compra → ENTRADA en la misma transacción y stock = Σ movimientos; kardex con saldo acumulado y paginado; estados OK/BAJO/SIN_STOCK con filtros; ajuste sin motivo → 400; merma o ajuste que dejaría stock negativo → 422 `BR-21b` sin cambios parciales (también con solicitudes simultáneas y con varios ingredientes en la función reutilizable); ingrediente desactivado → 409; rol RRHH → 403; evento de alertas | AC-S2-01, 02, 08 | BR-04, BR-20, BR-21b, BR-23, BR-45 | ✅ |
| IT-S2-02 | `test/alerts.int.test.ts` | Sin duplicados; correo enviado una vez; SMTP caído no bloquea | AC-S2-05, 06, O4 | BR-24, BR-25 | ⬜ |
| IT-S3-01 | `test/worklogs.int.test.ts` · `test/employees.int.test.ts` | Jornadas: 24 h exactas sí y 24.001 no, 0, negativas o no decimales → `400`, fecha futura → `400` con "hoy" en Panamá, día repetido → `409` (otro empleado sí), borrar y volver a registrar, día antes del ingreso o después de la salida → `400` (BR-27, también si está desactivado); empleado de salario fijo no registra horas → `400` (BR-26); reactivar con una salida ya pasada → `400` sin cambiar la planilla de los meses intermedios (BR-45); cambiar ingreso o salida que deja jornadas fuera → `400` (BR-27); febrero de 28 y 29 días, ingreso y salida el mismo día, por hora que sale a mitad de mes y redondeo por línea (1 centavo); empleados fijo y por hora (monto del otro tipo → `400`), lista con búsqueda sin tildes, desactivar fija la salida en hoy; planilla de referencia $5,600.00 → cargas $943.60 → $6,543.60, prorrateo con ingreso y salida, cargas de settings, mes inválido y matriz BR-42 (INVENTARIO `403`) | AC-S3-01, AC-S3-02 | BR-26, BR-27, BR-28, BR-29, BR-42, BR-45 | ✅ |
| IT-S3-03 | `test/fixed-expenses.int.test.ts` | Gasto mensual y anual (monto ÷ 12) con su aporte al mes; total sobre todos los gastos aunque la lista se pagine; fuera de vigencia no cuenta y el mes de inicio o de fin entra completo; validación de categoría, periodicidad, monto y fechas; editar y quitar el fin; desactivar fija el fin en hoy y reactivar lo borra; `404`; solo ADMIN (RRHH e INVENTARIO `403`) | AC-S3-03 | BR-30, BR-42, BR-45 | ✅ |
| IT-S3-02 | `test/operating-cost.int.test.ts` | Costo operativo contra el cálculo manual | O3, AC-S3-04 | BR-31 | ⬜ |
| IT-S4-01 | `test/orders.int.test.ts` | Tomar (sin movimiento), cancelar `TOMADA` (sin movimiento), pasar a cocina (congela + `SALIDA_PREPARACION`), pérdida (sin devolver inventario); plato incompleto → 422; stock insuficiente al pasar a cocina → 422 sin cambios parciales, incluso con dos solicitudes simultáneas | AC-S4-02 a 04, AC-S4-09, AC-S2-08 | BR-21, BR-21a, BR-35, BR-36, BR-21b | ⬜ |
| IT-S4-02 | `test/invoices.int.test.ts` | Facturar desde la orden sin mover inventario; impuesto según `sellsAlcohol`; anular → líneas `PERDIDA` y fuera de los reportes | AC-S4-01, AC-S4-05 | BR-34, BR-37 | ⬜ |
| IT-S4-03 | `test/profitability.int.test.ts` | Ranking por ganancia total | O5, AC-S4-06 | BR-38, BR-39 | ⬜ |
| IT-S4-04 | `test/export.int.test.ts` | Los totales del xlsx y del PDF coinciden con el JSON | O5, AC-S4-07 | BR-40 | ⬜ |
| IT-INF-01 | `test/health.int.test.ts` · `test/env.test.ts` | `/health`, formato de errores (ApiError, ZodError, JSON mal formado, payload grande), cabeceras de helmet, CORS solo para `CORS_ORIGIN`, roles en runtime y validación de variables de entorno (sin BD) | AC-INF-03, 04 | — | ✅ |
| IT-INF-02 | `test/static-web.int.test.ts` | En producción Express sirve el build de la SPA: `/` y las rutas de la SPA devuelven el `index.html`, los assets con hash se sirven como estáticos con `immutable`, las rutas `/api…` y `/health` nunca reciben el `index.html` (JSON o 404), una ruta con extensión de archivo que no existe responde 404 (no el `index.html`), sin build la API sigue respondiendo y no se puede escapar de la raíz con `..` | AC-INF-01 | — | ✅ |
| IT-INF-03 | `test/trust-proxy.int.test.ts` · `test/env.test.ts` | `TRUST_PROXY` acepta `'false'`, `'true'`, `'0'` (igual que `false`), un número de saltos o una lista de IP/CIDR (IPv4 e IPv6; y rechaza lo demás nombrando la variable); con `TRUST_PROXY=1` o `true` el límite de login cuenta la IP de `X-Forwarded-For` (cada IP tiene su cupo) y sin él cuenta la del socket | AC-INF-04 | BR-44 | ✅ |
| IT-DB-01 | `test/schema.test.ts` | Modelo de datos sin BD: 15 tablas en snake_case, enums (sin `REVERSO_ANULACION`, `SALIDA_VENTA` ni `STOCK_NEGATIVO`), precisión Decimal, ids, `onDelete: Restrict` y los `CHECK`, índices parciales y vistas de la migración inicial (compra con precio y cantidad > 0, margen mínimo 0 ≤ x < 100, merma, signo de movimientos, línea PERDIDA, fila única de settings) | AC-INF-02 | BR-02, BR-05, BR-09, BR-18, BR-20, BR-21a, BR-24, BR-45 | ✅ |
| IT-DB-02 | `test/ingredients.db.test.ts` | Repositorio Prisma de ingredientes contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL`): creación, compra con su `ENTRADA` en la misma transacción, costo vigente guardado redondeado a 6 decimales y los rechazos que antes llegaban a la BD como 500 — `wastePct` de más de 2 decimales, referencia de otra unidad base, costo que redondea a 0 y desbordamiento de `numeric(12,3)` — todo respondiendo `400`; `minStock` en el límite exacto de la columna | AC-S1-01, AC-S1-02, AC-S1-04, AC-INF-02 | BR-02, BR-04, BR-05, BR-08, BR-09, BR-11, BR-20 | ✅ |
| IT-DB-03 | `test/dishes.db.test.ts` | Repositorio Prisma de platos contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL`): receta con `numeric(12,3)`, costo con el precio vigente de `v_ingredient_current_cost` (fecha de compra y luego registro), transacción del reemplazo de receta (una línea con FK inválida deshace también el borrado), plato inexistente sin líneas huérfanas, ingrediente desactivado y nombre repetido → `409`, `affectedDishes` tras compra y merma, detalle < 300 ms | AC-S1-05, AC-S1-08, AC-INF-02, O1 | BR-06, BR-08, BR-14, BR-15, BR-45 | ✅ |
| IT-DB-06 | `test/employees.db.test.ts` | RRHH contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL`): empleado con `numeric(12,2)`, el `UNIQUE (employee_id, work_date)` real responde `409`, horas con 3 decimales, cambio de ingreso/salida frente a las jornadas (`workLogSpan`), el `CHECK` que impide el monto del otro tipo de pago, planilla con suma de horas por `groupBy` y prorrateo del fijo, borrar jornada → `204` y luego `404`; limpia lo que creó | AC-S3-01, AC-S3-02, AC-INF-02 | BR-26, BR-27, BR-28 | ✅ |
| IT-DB-07 | `test/fixed-expenses.db.test.ts` | Gastos fijos contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL`): monto `numeric(12,2)`, fechas `@db.Date` de vigencia, anual ÷ 12 y fuera de vigencia, desactivar fija el fin; limpia lo que creó | AC-S3-03, AC-INF-02 | BR-30 | ✅ |
| IT-SEED-01 | `test/seed.test.ts` | Semilla de la demo con repositorios en memoria: idempotente (dos corridas no duplican usuarios, ingredientes, compras, movimientos, platos, empleados ni gastos), coherente (costo > 0, merma < 100, stock nunca negativo, cada compra con su `ENTRADA`, un plato INCOMPLETO y dos bajo el margen mínimo), fechas de compra recientes, jornadas solo del mes en curso y hasta ayer, no pisa un plato editado, las contraseñas de los usuarios salen del entorno (o se generan al azar; en producción se rechazan las de ejemplo), y una corrida interrumpida entre dos compras, o entre crear un plato y su receta, se completa en la siguiente | AC-INF-01 | BR-05, BR-06, BR-08, BR-09, BR-11, BR-20, BR-27, BR-44, BR-45, BR-46 | ✅ |
| IT-DB-04 | `test/seed.db.test.ts` | La misma semilla contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL` o si la base ya trae datos de la demo): idempotencia por conteo en cada tabla, coherencia vista por los servicios de la API y arranque del contenedor con `SEED_DEMO=false`; limpia lo que sembró | AC-INF-01, AC-INF-02 | BR-05, BR-09, BR-20, BR-46 | ✅ |
| IT-DB-05 | `test/inventory.db.test.ts` | Inventario contra un PostgreSQL 18 real (corre en el CI y se omite sola sin `DATABASE_URL`): 8 mermas simultáneas sobre 100 g dejan exactamente 3 aplicadas y 5 `422` (el bloqueo `SELECT … FOR NO KEY UPDATE` de la fila del ingrediente), solicitudes con los mismos ingredientes en orden cruzado sin interbloqueo, redondeo a 3 decimales antes de comparar, solicitud con varios ingredientes todo o nada, merma contra desactivación simultánea y saldo acumulado del kardex calculado en la BD y conservado al paginar | AC-S2-08, AC-INF-02 | BR-20, BR-21b, BR-45 | ✅ |

### Otras verificaciones

| ID | Qué | Cómo | Criterio | Estado |
|----|-----|------|----------|--------|
| MV-HOOK-01 | Hook de firma | Commit de prueba con y sin `CLAUDECODE` | AC-INF-05 | ✅ (2026-12-08) |
| MV-INF-01 | Contingencia con compose | Levantar en una máquina limpia con Docker y con Podman, cronometrado | AC-INF-01 | ⬜ |
| MV-INF-05 | Demo en el contenedor | El job `contenedor` del CI arranca la imagen con `SEED_DEMO=true`, inicia sesión con el ADMIN, el INVENTARIO y el RRHH (200) y comprueba que `GET /api/v1/dishes` devuelve platos, uno INCOMPLETO y otro bajo el margen mínimo | AC-INF-01 | ✅ (CI) |
| MV-INF-02 | Correo real en el homelab | Disparar una alerta en producción y verla en el webmail de `admin@` | AC-INF-06 | ⬜ |
| MV-INF-03 | Humo del bundle compilado | `pnpm --filter api smoke` (build + arranque de `dist/server.js` con el entorno de `.env.example`, puerto 3001; detecta si `@costeo/shared` quedó como import externo) | AC-INF-01 | ✅ (2026-12-15) |
| MV-INF-04 | Imagen del contenedor | Job `contenedor` del CI: `docker build` de la imagen, arranque con migraciones aplicadas, respuesta en `/api/v1/health`, carga de `argon2` y usuario no root | AC-INF-01, AC-INF-04 | ✅ (2026-12-16, run 49686881691) |
| MV-UX-01 | Responsivo y accesibilidad | Checklist de DESIGN §10, capturas a 375 y 1280 px | AC-UX-01 a 04 | ⬜ |
| MV-DEMO-01 | Demo O1 y O3 | Cronometrar O1; comparar O3 con la hoja manual | O1, O3 | ⬜ |

### Web (frontend)

| ID | Archivo | Verifica | Criterio | Regla | Estado |
|----|---------|----------|----------|-------|--------|
| WT-NAV-01 | `lib/navigation.test.ts` | filterNavByRole por rol y defaultRouteForRole | AC-AUTH-03 | BR-42 | ✅ |
| WT-LOGIN-01 | `routes/LoginPage.test.tsx` | Login exitoso, error 401, error 429 | AC-AUTH-01 | BR-44 | ✅ |
| WT-METRIC-01 | `components/MetricCard.test.tsx` | formatCurrency y formatPercent, acepta string decimal (BR-02) | AC-S1-06 | BR-02 | ✅ |
| WT-ROUTE-01 | `components/ProtectedRoute.test.tsx` | Redirige a /login sin sesión, ErrorState con reintentar ante error de red | AC-AUTH-01 | BR-42 | ✅ |
| WT-ROUTE-02 | `components/ProtectedRoute.test.tsx` | RequireModule por rol (ADMIN, INVENTARIO, RRHH) | AC-AUTH-03 | BR-42 | ✅ |
| WT-BADGE-01 | `components/Badge.test.tsx` | Variantes, iconos, MarginBadge (BR-18), StockBadge (BR-23) | AC-S1-06, AC-S2-03 | BR-18, BR-23 | ✅ |
| WT-TABLE-01 | `components/Table.test.tsx` | Columnas, filas, mensaje vacío, onRowClick, scope='col' | AC-UX-01 | — | ✅ |
| WT-SELECT-01 | `components/Select.test.tsx` | Label, placeholder, error con aria-invalid, hint | AC-UX-01 | — | ✅ |
| WT-ERROR-01 | `components/ErrorState.test.tsx` | Mensaje, role='alert', botón de reintentar | AC-UX-01 | — | ✅ |
| WT-DEC-01 | `lib/decimal.test.ts` | Vista previa con decimal.js (sin flotantes): costo por unidad base de la compra, costo de receta (usa el costo de línea guardado si no cambió), incompleto sin precio, margen y nivel | AC-S1-02, AC-S1-05, AC-S1-06 | BR-02, BR-04, BR-05, BR-08, BR-13, BR-17, BR-22 | ✅ |
| WT-FMT-01 | `lib/format.test.ts` | Montos con `$` y 2 decimales, costo unitario con 4, margen con 1, cantidades y fechas sin corrimiento de zona | AC-S1-06 | BR-01, BR-02 | ✅ |
| WT-ING-01 | `features/ingredients/IngredientsPage.test.tsx` | Lista con costo vigente, merma con origen y banderas; búsqueda sin tildes y filtros; vacío y error; alta con merma de referencia que prellena el %; unidades de compra compatibles; 400 de un campo no visible como error del formulario; foco inicial en el nombre y confirmación al cerrar con cambios; 409 por nombre repetido junto al campo | AC-S1-01, AC-S1-03, AC-UX-02, AC-UX-03 | BR-04, BR-11 | ✅ |
| WT-ING-02 | `features/ingredients/IngredientDetailPage.test.tsx` | Detalle e historial; compra con costo por unidad antes de guardar y platos afectados después (O2); validación previa; 409 por ingrediente desactivado con "Reactivar"; borrar en uso (409) ofrece desactivar; foco del diálogo de borrar (Cancelar, luego Desactivarlo, y vuelve al disparador); aviso si falla «Ver compras anteriores»; borrar sin uso vuelve a la lista; 404 | AC-S1-02, AC-S1-09, AC-S1-11, AC-UX-02 | BR-05, BR-45 | ✅ |
| WT-DISH-01 | `features/dishes/DishesPage.test.tsx` | Orden por margen y resaltado bajo el mínimo; INCOMPLETO dice qué falta y no muestra $0; cambio de orden; aviso con "Reintentar" si falla una recarga con la tabla vieja en pantalla; pide todas las páginas (más de 100 platos); alta que lleva a la receta; precio 0 rechazado; INVENTARIO sin columnas de precio ni margen | AC-S1-08, AC-S1-10, AC-AUTH-04, AC-UX-03 | BR-08, BR-16, BR-22, BR-42 | ✅ |
| WT-DISH-02 | `features/dishes/DishDetailPage.test.tsx` | Cuenta del plato (precio − costo = te deja), margen, sugerido y desglose ordenado; incompleto con enlaces; 422 al activar sin receta; edición del precio con la respuesta de la API; INVENTARIO sin precio ni margen | AC-S1-04, AC-S1-06, AC-S1-07, AC-AUTH-04, AC-UX-03 | BR-08, BR-12, BR-16, BR-42 | ✅ |
| WT-DISH-03 | `features/dishes/RecipeEditorPage.test.tsx` | Costo oficial sin cambios; agregar con el buscador recalcula costo y margen en vivo; PUT en unidad base; cantidades en cero; ingrediente sin precio; 409 por desactivado (general y marcando la línea por `details[].path`, sin la cita "(BR-45)"); 400 junto a la línea; INVENTARIO sin margen | AC-S1-04, AC-S1-05, AC-AUTH-04 | BR-08, BR-12, BR-13, BR-42, BR-45 | ✅ |
| WT-PICK-01 | `features/dishes/IngredientPicker.test.tsx` | Combobox: abre al enfocar, ArrowDown/ArrowUp con vuelta, `aria-activedescendant` y `aria-selected`, Enter agrega, Esc cierra sin agregar, región viva siempre montada para "sin resultados" | AC-S1-04, AC-UX-02 | — | ✅ |
| WT-DIALOG-01 | `components/Dialog.test.tsx` | Título `h2` con descripción accesible; foco inicial en `data-autofocus` o el primer control (nunca en "Cerrar"); Esc cierra y el foco vuelve al disparador; confirmación al cerrar con cambios sin guardar | AC-UX-02 | — | ✅ |
| WT-RES-01 | `lib/useResource.test.tsx` | Cargando → con datos; `reload` conserva los datos y expone el error; al cambiar de id descarta los datos y con `keepPrevious` los conserva; cancela la petición anterior | — | — | ✅ |
| WT-ERR-01 | `lib/errors.test.ts` | Mensajes llanos para red, 403, 404 y 5xx; quita la cita "(BR-xx)"; errores por campo y los de campos no visibles como error del formulario; claves del prototipo | AC-S1-07 | BR-12 | ✅ |
| WT-ING-01 | `features/ingredients/IngredientsPage.test.tsx` | Lista con costo vigente, merma con origen y banderas; búsqueda sin tildes y filtros; vacío y error; alta con merma de referencia que prellena el %; unidades de compra compatibles; 409 por nombre repetido junto al campo | AC-S1-01, AC-S1-03, AC-UX-01 | BR-04, BR-11 | ✅ |
| WT-ING-02 | `features/ingredients/IngredientDetailPage.test.tsx` | Detalle e historial; compra con costo por unidad antes de guardar y platos afectados después (O2); validación previa; 409 por ingrediente desactivado con "Reactivar"; borrar en uso (409) ofrece desactivar; borrar sin uso vuelve a la lista; 404 | AC-S1-02, AC-S1-09, AC-S1-11 | BR-05, BR-45 | ✅ |
| WT-DISH-01 | `features/dishes/DishesPage.test.tsx` | Orden por margen y resaltado bajo el mínimo; INCOMPLETO dice qué falta y no muestra $0; cambio de orden; alta que lleva a la receta; precio 0 rechazado; INVENTARIO sin columnas de precio ni margen | AC-S1-08, AC-S1-10, AC-AUTH-04 | BR-08, BR-16, BR-22, BR-42 | ✅ |
| WT-DISH-02 | `features/dishes/DishDetailPage.test.tsx` | Cuenta del plato (precio − costo = te deja), margen, sugerido y desglose ordenado; incompleto con enlaces; 422 al activar sin receta; edición del precio con la respuesta de la API; INVENTARIO sin precio ni margen | AC-S1-04, AC-S1-06, AC-S1-07, AC-AUTH-04 | BR-08, BR-12, BR-16, BR-42 | ✅ |
| WT-DISH-03 | `features/dishes/RecipeEditorPage.test.tsx` | Costo oficial sin cambios; agregar con el buscador recalcula costo y margen en vivo; PUT en unidad base; cantidades en cero; ingrediente sin precio; 409 por desactivado; 400 junto a la línea; INVENTARIO sin margen | AC-S1-04, AC-S1-05, AC-AUTH-04 | BR-08, BR-12, BR-13, BR-42, BR-45 | ✅ |
| WT-INV-01 | `features/inventory/preview.test.ts` | Vista previa del stock con decimal.js: conversión kg/L a unidad base sin flotantes, stock restante y aviso de que quedaría negativo | AC-S2-08 | BR-02, BR-04, BR-21b | ✅ |
| WT-INV-02 | `features/inventory/InventoryPage.test.tsx` | Stock, mínimo y estado con filas resaltadas (bajo y sin stock) y resumen arriba; filtro por estado pedido a la API con conteos estables; búsqueda sin tildes; vacío y error con reintento | AC-S2-03, AC-UX-01 | BR-20, BR-23 | ✅ |
| WT-INV-03 | `features/inventory/InventoryDetailPage.test.tsx` | Detalle con kardex y saldo tras cada movimiento; ajuste sin motivo frenado antes de enviar; ajuste que falta enviado con signo y kardex actualizado; merma en kg; aviso previo y 422 explicado sin jerga; 409 por desactivado con "Reactivar"; sin botones si está desactivado; 404 | AC-S2-01, AC-S2-02, AC-S2-08, AC-UX-01 | BR-04, BR-20, BR-21b, BR-45 | ✅ |
| WT-HR-01 | `features/hr/EmployeesPage.test.tsx` | Lista con el pago de cada tipo, salida y resumen; búsqueda sin tildes y filtros; vacío y error con reintentar; alta de un empleado fijo (envía `monthlySalary`) y por hora (tarifa con coma, sin salario); validación previa; 400 de un campo no visible arriba; foco inicial | AC-S3-01, AC-UX-02 | BR-26 | ✅ |
| WT-HR-02 | `features/hr/EmployeeDetailPage.test.tsx` | Detalle del fijo (sin formulario de horas) y del por hora (horas del mes con total y pago, 8.5 h × $3.25 = $27.63); registrar horas y recargar; no envía 0, > 24 ni más de 3 decimales; día repetido (409) junto al campo; corregir una jornada con confirmación; desactivar con confirmación y reactivar; editar solo lo que cambió; 404; sin permiso de escritura | AC-S3-01 | BR-26, BR-27, BR-42, BR-45 | ✅ |
| WT-HR-03 | `features/hr/PayrollPage.test.tsx` · `components/MonthSwitcher.test.tsx` · `lib/months.test.ts` | Planilla con cuenta (planilla + cada carga = total), cómo se calcula cada empleado (días o horas × tarifa), cambio de mes, vacío y error; selector de mes con tope; meses en español y cruce de año | AC-S3-02 | BR-28, BR-29 | ✅ |
| WT-EXP-01 | `features/expenses/ExpensesPage.test.tsx` | Total del mes y aporte de cada gasto (anual = un doceavo, fuera de vigencia señalado); cambio de mes; vacío y error con reintentar; alta de un gasto anual con el aviso "se reparte en 12 meses"; validación previa; 400 de un campo no visible arriba; editar solo lo que cambió; desactivar con confirmación y reactivar | AC-S3-03, AC-UX-02 | BR-30, BR-45 | ✅ |

Las pruebas de pantallas simulan `fetch` con `src/test/api-mock.ts` (rutas `MÉTODO /ruta`, registra el cuerpo enviado), usan datos ficticios de `src/test/fixtures.ts` y montan la pantalla en su ruta con `src/test/render.tsx` (router en memoria + toasts). La sesión se simula con `vi.mock("../../lib/auth")`.
