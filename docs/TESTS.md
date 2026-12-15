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

El CI usa un `services: postgres:18` y se define en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (AC-INF-02). Corre en cada push a `dev` y en cada pull request hacia `main` o `dev`, sobre `ubuntu-latest`, con Node 24 y la versión de pnpm del `packageManager`: instala con `--frozen-lockfile` y luego ejecuta, en este orden, `prisma generate`, `pnpm lint`, `pnpm typecheck`, `prisma migrate deploy` (valida que la migración inicial se aplica en un PostgreSQL 18 limpio), `pnpm test`, la cobertura del dominio y `pnpm build`.

## 3. Matriz de trazabilidad

Estado: ⬜ por escribir · ✅ pasando · ❌ fallando.

### Unitarias (dominio)

| ID prueba | Archivo | Verifica | Criterio | Regla | Estado |
|-----------|---------|----------|----------|-------|--------|
| UT-COST-01 | `domain/costing/units.test.ts` | Factores de conversión y rechazo entre familias | AC-S1-01 | BR-04 | ✅ |
| UT-COST-02 | `domain/costing/unit-cost.test.ts` | Costo por unidad base desde la compra; rechaza cantidad o precio pagado en 0 | AC-S1-02 | BR-05 | ✅ |
| UT-COST-03 | `domain/costing/current-price.test.ts` | Selección del último precio con desempate | AC-S1-03 | BR-06 | ✅ |
| UT-COST-04 | `domain/costing/waste.test.ts` | Costo efectivo con merma | AC-S1-04 | BR-10 | ✅ |
| UT-COST-08 | `domain/costing/waste-reference.test.ts` · `packages/shared/src/waste-reference.test.ts` | Catálogo válido (0 ≤ % < 100, claves únicas, coincide con MERMA.md), validación Zod del % explícito, errores tipados BR-11 y reglas de origen REFERENCIA / PERSONALIZADA / SIN_DEFINIR | AC-S1-04 | BR-09, BR-11, BR-11b | ✅ |
| UT-COST-09 | `domain/costing/decimal.test.ts` | Constructor Decimal aislado de cambios globales y redondeo half-up de dinero y porcentajes negativos al serializar | AC-S1-06 | BR-02 | ✅ |
| UT-COST-05 | `domain/costing/dish-cost.test.ts` | Suma de líneas, caso de referencia $2.64 | AC-S1-05, O1 | BR-13 | ✅ |
| UT-COST-06 | `domain/costing/margin.test.ts` | Margen, margen negativo, precio sugerido | AC-S1-06 | BR-17, BR-19 | ✅ |
| UT-COST-07 | `domain/costing/dish-cost.test.ts` | Costo incompleto cuando falta un precio | AC-S1-07 | BR-08 | ✅ |
| UT-INV-01 | `domain/costing/consumption.test.ts` | Consumo bruto por porciones al pasar a cocina | AC-S4-03 | BR-21 | ✅ |
| UT-ORD-01 | `domain/orders/transitions.test.ts` | Máquina de estados de la línea de orden: transiciones válidas e inválidas, motivo obligatorio en pérdida | AC-S4-09 | BR-21a | ⬜ |
| UT-ORD-02 | `domain/orders/losses.test.ts` | Suma de pérdidas por motivo y plato | AC-S4-10 | BR-38b | ⬜ |
| UT-ALR-01 | `domain/alerts/evaluate.test.ts` | Activar y resolver la alerta de margen | AC-S2-04, O4 | BR-22 | ⬜ |
| UT-ALR-02 | `domain/alerts/evaluate.test.ts` | Activar y resolver la alerta de stock (≤ mínimo) | AC-S2-03, O4 | BR-23 | ⬜ |
| UT-OPX-01 | `domain/opex/payroll.test.ts` | Salario fijo prorrateado por días, por hora, cargas 13.25 + 1.50 + 2.10 % | AC-S3-02 | BR-28, BR-29 | ⬜ |
| UT-OPX-02 | `domain/opex/fixed-expenses.test.ts` | Mensual, anual/12, fuera de vigencia | AC-S3-03 | BR-30 | ⬜ |
| UT-OPX-03 | `domain/opex/operating-cost.test.ts` | Suma y desglose porcentual | AC-S3-04, O3 | BR-31, BR-32 | ⬜ |
| UT-FAC-01 | `domain/invoicing/totals.test.ts` | Subtotal, impuesto (exento sin alcohol, 7 % con alcohol), total | AC-S4-01 | BR-34 | ⬜ |

### Integración (API)

| ID prueba | Archivo | Verifica | Criterio | Regla | Estado |
|-----------|---------|----------|----------|-------|--------|
| IT-AUTH-01 | `test/auth.int.test.ts` | Login válido e inválido, token vencido | AC-AUTH-01, 02 | BR-44 | ⬜ |
| IT-AUTH-02 | `test/permissions.int.test.ts` | Matriz de roles parametrizada (403) | AC-AUTH-03, 04 | BR-42, BR-43 | ⬜ |
| IT-S1-01 | `test/dishes.int.test.ts` | `GET /dishes/:id` con desglose, tiempo < 300 ms | O1 | BR-13, BR-17 | ⬜ |
| IT-S1-02 | `test/recalc.int.test.ts` | Una compra nueva cambia el costo de N platos y reevalúa las alertas | O2, AC-S1-08 | BR-14, BR-15 | ⬜ |
| IT-S1-03 | `test/ingredients.int.test.ts` | Borrar un ingrediente en uso → 409 | AC-S1-09 | BR-45 | ⬜ |
| IT-S2-01 | `test/inventory.int.test.ts` | Compra → ENTRADA en la misma transacción; ajuste sin motivo; merma o ajuste que dejaría stock negativo → 422 | AC-S2-01, 02, 08 | BR-20, BR-21b | ⬜ |
| IT-S2-02 | `test/alerts.int.test.ts` | Sin duplicados; correo enviado una vez; SMTP caído no bloquea | AC-S2-05, 06, O4 | BR-24, BR-25 | ⬜ |
| IT-S3-01 | `test/worklogs.int.test.ts` | Validaciones de horas | AC-S3-01 | BR-27 | ⬜ |
| IT-S3-02 | `test/operating-cost.int.test.ts` | Costo operativo contra el cálculo manual | O3, AC-S3-04 | BR-31 | ⬜ |
| IT-S4-01 | `test/orders.int.test.ts` | Tomar (sin movimiento), cancelar `TOMADA` (sin movimiento), pasar a cocina (congela + `SALIDA_PREPARACION`), pérdida (sin devolver inventario); plato incompleto → 422; stock insuficiente al pasar a cocina → 422 sin cambios parciales, incluso con dos solicitudes simultáneas | AC-S4-02 a 04, AC-S4-09, AC-S2-08 | BR-21, BR-21a, BR-35, BR-36, BR-21b | ⬜ |
| IT-S4-02 | `test/invoices.int.test.ts` | Facturar desde la orden sin mover inventario; impuesto según `sellsAlcohol`; anular → líneas `PERDIDA` y fuera de los reportes | AC-S4-01, AC-S4-05 | BR-34, BR-37 | ⬜ |
| IT-S4-03 | `test/profitability.int.test.ts` | Ranking por ganancia total | O5, AC-S4-06 | BR-38, BR-39 | ⬜ |
| IT-S4-04 | `test/export.int.test.ts` | Los totales del xlsx y del PDF coinciden con el JSON | O5, AC-S4-07 | BR-40 | ⬜ |
| IT-INF-01 | `test/health.int.test.ts` · `test/env.test.ts` | `/health`, formato de errores (ApiError, ZodError, JSON mal formado, payload grande), cabeceras de helmet, CORS solo para `CORS_ORIGIN`, roles en runtime y validación de variables de entorno (sin BD) | AC-INF-03, 04 | — | ✅ |
| IT-DB-01 | `test/schema.test.ts` | Modelo de datos sin BD: 15 tablas en snake_case, enums (sin `REVERSO_ANULACION`, `SALIDA_VENTA` ni `STOCK_NEGATIVO`), precisión Decimal, ids, `onDelete: Restrict` y los `CHECK`, índices parciales y vistas de la migración inicial (compra con precio y cantidad > 0, margen mínimo 0 ≤ x < 100, merma, signo de movimientos, línea PERDIDA, fila única de settings) | AC-INF-02 | BR-02, BR-05, BR-09, BR-18, BR-20, BR-21a, BR-24, BR-45 | ✅ |

### Otras verificaciones

| ID | Qué | Cómo | Criterio | Estado |
|----|-----|------|----------|--------|
| MV-HOOK-01 | Hook de firma | Commit de prueba con y sin `CLAUDECODE` | AC-INF-05 | ✅ (2026-12-08) |
| MV-INF-01 | Contingencia con compose | Levantar en una máquina limpia con Docker y con Podman, cronometrado | AC-INF-01 | ⬜ |
| MV-INF-02 | Correo real en el homelab | Disparar una alerta en producción y verla en el webmail de `admin@` | AC-INF-06 | ⬜ |
| MV-INF-03 | Humo del bundle compilado | `pnpm --filter api smoke` (build + arranque de `dist/server.js` con el entorno de `.env.example`, puerto 3001; detecta si `@costeo/shared` quedó como import externo) | AC-INF-01 | ✅ (2026-12-15) |
| MV-UX-01 | Responsivo y accesibilidad | Checklist de DESIGN §10, capturas a 375 y 1280 px | AC-UX-01 a 04 | ⬜ |
| MV-DEMO-01 | Demo O1 y O3 | Cronometrar O1; comparar O3 con la hoja manual | O1, O3 | ⬜ |
