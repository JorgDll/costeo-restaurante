# API REST

> Contrato de la API. Base: `/api/v1`. Formato: JSON UTF-8. Los roles y reglas que se citan están en [BUSINESS_RULES.md](BUSINESS_RULES.md); el modelo, en [DATABASE.md](DATABASE.md).
>
> Este documento se actualiza **en el mismo commit** que agrega o cambia un endpoint. Estado: 📝 diseñado · ✅ implementado y probado.

## 1. Convenciones

| Tema | Convención |
|------|------------|
| URL | `http://localhost:3006/api/v1` (contingencia), `https://costeo.home.tessdra.com/api/v1` (homelab, HTTPS con certificado válido) |
| Autenticación | `Authorization: Bearer <token>` en todo, salvo `POST /auth/login` y `GET /health` |
| Roles | Se indican en cada endpoint: **A** = ADMIN, **I** = INVENTARIO, **R** = RRHH (BR-42) |
| Dinero y decimales | Se envían como **string** decimal (`"9.50"`) para no perder precisión (BR-02). Las cantidades también (`"1.250"`). |
| Fechas | ISO 8601: `"2026-12-08"` (fecha) y `"2026-12-08T14:30:00Z"` (instante). Mes: `"2026-12"`. |
| Paginación | `?page=1&pageSize=20`. Respuesta: `{ "data": [...], "page": 1, "pageSize": 20, "total": 57 }`. |
| Orden y filtros | `?sort=margin:asc&q=pollo&active=true` |
| IDs | UUID, salvo `orders` e `invoices` (número consecutivo). |

### Errores

Todas las respuestas de error tienen la misma forma:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Hay datos inválidos en la solicitud.",
    "details": [{ "path": "salePrice", "message": "Debe ser mayor que 0" }]
  }
}
```

Cuando el rechazo viene de una regla del motor de costos o de la resolución de la merma, `details` cita la regla en lugar del campo (`rule` + `message`, sin `path`):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Hay datos inválidos en la solicitud.",
    "details": [{ "rule": "BR-05", "message": "totalPrice debe ser mayor que cero" }]
  }
}
```

| HTTP | `code` | Cuándo |
|------|--------|--------|
| 400 | `VALIDATION_ERROR` | Falla Zod o JSON mal formado (body-parser); también el rechazo de una regla del motor citada en `details[0].rule` |
| 401 | `UNAUTHENTICATED` | Falta el token o es inválido |
| 403 | `FORBIDDEN` | El rol no tiene permiso (BR-43) |
| 404 | `NOT_FOUND` | No existe el recurso |
| 429 | `RATE_LIMITED` | Demasiados intentos en `POST /auth/login` (10 por IP cada 15 minutos); la respuesta lleva `Retry-After` |
| 409 | `CONFLICT` | Duplicado o violación de una regla de integridad (BR-45) |
| 413 | `VALIDATION_ERROR` | Payload demasiado grande (body-parser) |
| 422 | `BUSINESS_RULE` | Viola una regla de negocio; `details[0].rule` = `"BR-36"`. Ej. stock insuficiente: `{ "rule": "BR-21b", "ingredient": "Cebolla", "required": "120.000", "available": "80.000", "unit": "G" }` |
| 500 | `INTERNAL` | Error inesperado (sin trazas en la respuesta) |

Otros errores 4xx de los middlewares de Express (p. ej. charset no soportado → 415) responden con ese mismo estado y `VALIDATION_ERROR`, sin exponer el detalle interno.

## 2. Endpoints

### Salud

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/health` | público | `{ "status": "ok" }`; lo vigila Uptime Kuma. Los campos `db` y `version` se agregan con `esquema-bd` | ✅ |

### Autenticación y usuarios (Base)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| POST | `/auth/login` | público | Devuelve el token y el usuario. Credenciales inválidas, correo inexistente o usuario inactivo: el mismo `401` genérico | ✅ |
| GET | `/auth/me` | A I R | Usuario actual | ✅ |
| GET | `/users` | A | Lista paginada de usuarios (`?page=1&pageSize=20`, máximo 100) | ✅ |
| POST | `/users` | A | Crear un usuario (`email`, `fullName`, `role`, `password` de 8 a 128 caracteres) → `201`; correo repetido → `409` | ✅ |
| PATCH | `/users/:id` | A | Editar (`email`, `fullName`, `password`), cambiar el rol o desactivar (`active: false`); no se borran (BR-45). Un admin no puede desactivarse ni quitarse el rol a sí mismo (`409`) | ✅ |
| GET | `/settings` | A | Configuración | ✅ |
| PUT | `/settings` | A | Actualizar el margen mínimo (`minMarginPct`, 0 ≤ x < 100, BR-18), `sellsAlcohol` y `taxRatePct` (BR-34), las cargas `cssPct`, `eduInsurancePct` y `occupationalRiskPct` (BR-29) y `alertEmailTo`. Acepta un subconjunto de campos (al menos uno); los porcentajes van como string decimal con hasta 2 decimales | ✅ |

Notas:

- `GET /users` responde con la paginación estándar: `?page=1&pageSize=20` (por defecto 1 y 20; `pageSize` máximo 100, más allá responde `400`) y `{ "data": [...], "page": 1, "pageSize": 20, "total": 4 }`, ordenado por fecha de alta.
- `POST /auth/login` limita los intentos a 10 por IP cada 15 minutos y responde `429 RATE_LIMITED`. El token es un JWT HS256 firmado con `JWT_SECRET` que vence según `JWT_EXPIRES_IN` (por defecto `8h`); la API exige `exp` y `sub` y rechaza otros algoritmos. En cada petición la API vuelve a leer al usuario: si fue desactivado responde `401` y un cambio de rol aplica de inmediato.
- Ninguna respuesta incluye el hash de la contraseña (AC-AUTH-05). Los correos se normalizan a minúsculas.
- Los errores de rol usan `403 FORBIDDEN`; la matriz BR-42 vive en `packages/shared/src/permissions.ts` y los routers la aplican con `requirePermission(<módulo>, "read" | "write")`.

```bash
curl -X POST http://localhost:3006/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@demo.local","password":"<de .env.example>"}'
```

```json
{
  "token": "eyJhbGciOi...",
  "expiresIn": "8h",
  "user": { "id": "5b1c…", "email": "admin@demo.local", "fullName": "Administrador Demo", "role": "ADMIN", "active": true, "createdAt": "2026-12-15T17:00:00.000Z" }
}
```

Credenciales inválidas (`401`):

```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Correo o contraseña incorrectos." } }
```

```bash
curl -X PUT http://localhost:3006/api/v1/settings \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"minMarginPct":"35.00","sellsAlcohol":true,"taxRatePct":"7.00"}'
```

```json
{
  "minMarginPct": "35.00",
  "sellsAlcohol": true,
  "taxRatePct": "7.00",
  "cssPct": "13.25",
  "eduInsurancePct": "1.50",
  "occupationalRiskPct": "2.10",
  "alertEmailTo": "admin@demo.local"
}
```

Un `minMarginPct` de `"100"` responde `400 VALIDATION_ERROR` con `details: [{ "path": "minMarginPct", "message": "Debe ser un decimal con hasta 2 decimales, mayor o igual que 0 y menor que 100." }]`.

### Ingredientes y compras (S1)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/ingredients` | A I | Lista con costo vigente, stock, merma con su origen (`wastePct`, `wasteOrigin`) y banderas (`missingPrice`, `belowMinStock`), paginada y ordenada por nombre | ✅ |
| POST | `/ingredients` | A I | Crear. Con `wasteReferenceKey` prellena la merma de referencia; con `wastePct` explícito queda `PERSONALIZADA` (BR-11) → `201`; nombre repetido → `409` | ✅ |
| GET | `/waste-references` | A I | Catálogo de merma de referencia `{ "data": [...] }` (clave, nombre, unidad base, %, origen) para el formulario ([MERMA.md](MERMA.md)) | ✅ |
| GET | `/ingredients/:id` | A I | Detalle con el mismo formato de la lista | ✅ |
| PATCH | `/ingredients/:id` | A I | Editar (el costo derivado se recalcula en la consulta, BR-14/BR-15) o desactivar; si cambió la merma, la respuesta trae `affectedDishes` (BR-15). La unidad base no se edita; la familia de `defaultPurchaseUnit` se comprueba contra ella (`400`, BR-04) | ✅ |
| DELETE | `/ingredients/:id` | A I | Borrar; en uso (receta, compras, movimientos o alertas) → `409` (BR-45); el cliente ofrece desactivarlo con `PATCH active:false`; sin uso → `204` | ✅ |
| GET | `/ingredients/:id/purchases` | A I | Historial de precios (BR-07), de la compra más reciente, paginado | ✅ |
| POST | `/ingredients/:id/purchases` | A I | Registrar una compra: actualiza el costo vigente y el stock. Ingrediente desactivado → `409` con un mensaje que indica reactivarlo (BR-45, AC-S1-11) | ✅ |

Notas:

- **Merma (BR-11, BR-11b).** Al crear: `wasteReferenceKey` copia el % del catálogo con origen `REFERENCIA`; un `wastePct` explícito prevalece con origen `PERSONALIZADA` (y conserva la clave como metadato si se envían ambos); sin ninguno queda `0` y `SIN_DEFINIR`. La referencia `limon` no define % y exige uno explícito (`400`). Cada referencia declara la unidad base a la que aplica (`baseUnit`): elegirla para un ingrediente de otra unidad responde `400` citando BR-11, tanto al crear como al editar (las referencias sin unidad, como `sin-merma`, valen para cualquier ingrediente). `wastePct` acepta hasta 2 decimales (`99.99` es el máximo válido; algo como `99.999` responde `400` citando BR-09, en vez de dejar que la BD lo redondee a 100 y reviente el `CHECK`). Al editar: la merma solo cambia si se envía `wastePct` o `wasteReferenceKey`; enviar solo `wastePct` la deja `PERSONALIZADA` sin clave; enviar solo la clave vuelve a copiar su valor. Cambiar el catálogo después no altera los ingredientes existentes (el valor se copió).
- **Compras (BR-04 a BR-06, BR-20).** `quantity` y `totalPrice` viajan como string decimal y deben ser mayores que 0 (`400` con `details[0].rule = "BR-05"`); la `unit` debe ser de la familia de la unidad base (`400`, `BR-04`). El `unitCostBase` lo calcula el motor y se guarda redondeado a los 6 decimales de la columna (`numeric(14,6)`): si ese redondeo diera `0.000000` (p. ej. $0.01 por toneladas) la compra se rechaza (`400`, `BR-05`), porque el ingrediente no puede quedar con costo 0 y pasar por "costo completo" (BR-08). La cantidad convertida a unidad base no puede pasar de `999999999.999` (tope de `numeric(12,3)`; p. ej. `999999999` kg → `400` con `details[0].path = "quantity"`). La compra se guarda junto con su movimiento `ENTRADA` en la misma transacción: el `stock` de la respuesta es la suma de movimientos (BR-20). Las compras no se editan ni se borran (BR-07).
- **Compra de un ingrediente desactivado (BR-45, AC-S1-11).** `POST /ingredients/:id/purchases` sobre un ingrediente con `active: false` responde `409 CONFLICT` con el mensaje «El ingrediente está desactivado: reactívalo antes de registrar compras.» y no registra ni la compra ni su `ENTRADA`. La alternativa es reactivarlo con `PATCH /ingredients/:id` (`{ "active": true }`); después la compra se acepta con `201`.
- **Punto de extensión (O2) y platos afectados (BR-15).** Al registrar una compra y al cambiar merma o stock mínimo, el servicio invoca los hooks de `IngredientEvents` (`apps/api/src/modules/ingredients/events.ts`). `createApp` ya engancha el de los platos (`modules/dishes/events.ts`) y lo compone con `AppDeps.ingredientEvents` mediante `mergeIngredientEvents`: la tarea `alertas` se suma ahí para llenar `alertsTriggered` (BR-22, BR-23). `affectedDishes` lista los platos **activos** que usan el ingrediente, con su costo ya recalculado (`{ id, name, costStatus, cost }`, sin precio de venta ni margen); lo informan la respuesta de la compra y la del `PATCH /ingredients/:id` cuando cambió la **merma** (cambiar el nombre o el stock mínimo no mueve costos: `[]`). El costo de los platos es derivado y se recalcula al consultar (BR-14): el hook solo lo informa. `alertsTriggered` lista las alertas activadas (ver Alertas).
- **Decimales de presentación (BR-02).** `currentUnitCost` y `effectiveUnitCost` viajan redondeados a **4 decimales solo para mostrar**; el valor que se guarda tiene la precisión de la columna (`numeric(14,6)`, redondeado al registrar la compra) y **el costo de los platos siempre lo calcula la API con ese valor almacenado** (BR-13, BR-14). Recalcular costos en el cliente con los 4 decimales de la respuesta da números distintos: no se hace.

```bash
curl -X POST http://localhost:3006/api/v1/ingredients/9f2e…/purchases \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"purchasedAt":"2026-12-08","quantity":"5","unit":"KG","totalPrice":"47.50","supplier":"Mercado de Abastos"}'
```

```json
{
  "purchase": { "id": "c41a…", "ingredientId": "9f2e…", "purchasedAt": "2026-12-08", "unitCostBase": "0.0095", "unit": "KG", "quantity": "5.000", "totalPrice": "47.50", "supplier": "Mercado de Abastos" },
  "ingredient": { "id": "9f2e…", "name": "Carne de res", "currentUnitCost": "0.0095", "effectiveUnitCost": "0.0106", "stock": "5000.000", "baseUnit": "G", "wastePct": "10.00", "wasteOrigin": "REFERENCIA", "missingPrice": false, "belowMinStock": false },
  "affectedDishes": [{ "id": "1a…", "name": "Ropa vieja", "costStatus": "COMPLETO", "cost": "3.42" }],
  "alertsTriggered": []
}
```

> `alertsTriggered` lo llena el módulo de alertas (O2); el costo por unidad base se serializa con 4 decimales y el stock con 3 (BR-02).

### Platos y recetas (S1)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/dishes` | A I | Lista paginada con `cost`, `salePrice`, `grossProfit`, `margin`, `costStatus` (`COMPLETO` / `INCOMPLETO`), `suggestedPrice` y `belowMinMargin`. Filtros `q` (nombre), `active`; orden `sort=name:asc\|name:desc\|margin:asc\|margin:desc` (por defecto nombre). **I** no recibe precio ni margen (BR-42). | ✅ |
| POST | `/dishes` | A | Crear (nombre, categoría, precio) → `201`; nace **inactivo** hasta tener receta (BR-12); nombre repetido → `409` | ✅ |
| GET | `/dishes/:id` | A I | Detalle con el desglose del costo por línea (O1) | ✅ |
| PATCH | `/dishes/:id` | A | Editar nombre, categoría, precio (> 0, BR-16) o activar/desactivar. Activar sin receta → `422` BR-12. No se borra: se desactiva (BR-45) | ✅ |
| PUT | `/dishes/:id/recipe` | A I | Reemplazar la receta completa en una transacción | ✅ |

Notas:

- **Permisos (BR-42, AC-AUTH-04).** Leer platos exige `dish_cost` (A, I); crear el plato o cambiar su precio y estado, `sale_pricing` (solo A); la receta, `recipes` (A, I). RRHH recibe `403` en todo. La respuesta de **INVENTARIO** trae el costo y el desglose pero **no** `salePrice`, `margin`, `grossProfit`, `suggestedPrice`, `minMargin` ni `belowMinMargin`; y si pide `sort=margin:*`, la lista va ordenada por nombre (ordenar por margen delataría el margen).
- **Costo derivado (BR-13, BR-14).** El costo, el margen y el precio sugerido **nunca se guardan**: se calculan en cada consulta con la receta y el costo vigente de cada ingrediente (BR-06). Cada línea cuesta `cantidad neta × costo efectivo` (costo vigente ÷ (1 − merma), BR-10) sin redondeos intermedios; `cost` es la suma, redondeada a 2 decimales solo al serializar. Caso de referencia: carne 250 g a $0.0095/g con 10 % de merma → `"2.64"`.
- **Margen y precio sugerido (BR-17, BR-19).** `grossProfit = salePrice − cost`; `margin = grossProfit ÷ salePrice × 100` (1 decimal, admite negativos); `suggestedPrice = cost ÷ (1 − minMargin/100)` con el margen mínimo de `/settings`. `belowMinMargin` compara sin redondear (BR-22).
- **Costo incompleto (BR-08, BR-12).** Si algún ingrediente no tiene compras, `costStatus` es `INCOMPLETO`, `cost`, `grossProfit`, `margin` y `suggestedPrice` van `null` y `missing` lista `{ ingredientId, name }`; las líneas sin precio llevan `unitCost`, `effectiveUnitCost` y `lineCost` en `null` (nunca $0). Un plato sin receta también es `INCOMPLETO` con `lines: []`.
- **Receta (`PUT /dishes/:id/recipe`).** Cuerpo `{ "lines": [{ "ingredientId", "quantity", "unit" }] }`. `quantity` es la cantidad **neta en crudo y limpia por porción** (BR-12), string decimal > 0 con hasta 3 decimales; `unit` debe ser la unidad base del ingrediente (BR-03). Al menos una línea, sin ingredientes repetidos (`400`, `details[].path = "lines.<i>.ingredientId"`). Ingrediente inexistente → `400`; **desactivado → `409`** (BR-45). Si cualquier línea es inválida no se escribe nada: la receta anterior sigue intacta. El reemplazo borra y reinserta las líneas en una transacción. Responde el detalle del plato.
- **Paginación.** `{ "data": [...], "page", "pageSize", "total" }`, `pageSize` hasta 100 (20 por defecto). Como el margen es derivado, la lista calcula el costo de todos los platos que cumplen el filtro y pagina después (una sola consulta de costos vigentes, sin N+1).
- **Decimales (BR-02).** Todos viajan como string: `cost`, `grossProfit`, `salePrice`, `suggestedPrice`, `lineCost` con 2 decimales; `margin` y `minMargin` con 1; `netQuantity` con 3; `unitCost` y `effectiveUnitCost` con 4 **solo para mostrar** (el cálculo usa la precisión completa del costo guardado: no recalcules en el cliente).

```bash
curl http://localhost:3006/api/v1/dishes/1a… -H "Authorization: Bearer $TOKEN"
```

```json
{
  "id": "1a…", "name": "Ropa vieja", "category": "Platos fuertes", "active": true,
  "salePrice": "7.50", "cost": "3.42", "grossProfit": "4.08", "margin": "54.4",
  "minMargin": "30.0", "belowMinMargin": false, "costStatus": "COMPLETO", "suggestedPrice": "4.89",
  "lines": [
    { "ingredientId": "9f2e…", "name": "Carne de res", "netQuantity": "250.000", "baseUnit": "G",
      "unitCost": "0.0095", "wastePct": "10.00", "wasteOrigin": "PERSONALIZADA", "effectiveUnitCost": "0.0106", "lineCost": "2.64" },
    { "ingredientId": "77…", "name": "Cebolla", "netQuantity": "60.000", "baseUnit": "G",
      "unitCost": "0.0012", "wastePct": "12.00", "wasteOrigin": "REFERENCIA", "effectiveUnitCost": "0.0014", "lineCost": "0.08" }
  ],
  "missing": []
}
```

> El ejemplo muestra 2 de las líneas de la receta; `cost` es la suma de todas. Los campos `createdAt` y `updatedAt` se omiten.

```json
// PUT /dishes/:id/recipe
{ "lines": [
  { "ingredientId": "9f2e…", "quantity": "250", "unit": "G" },
  { "ingredientId": "77…", "quantity": "60", "unit": "G" }
] }
```

### Inventario (S2)

El stock es la suma de los movimientos en unidad base (BR-20). Las entradas las crean las compras y las salidas por preparación son automáticas al pasar a "En cocina" (BR-21): los movimientos manuales son solo `SALIDA_MERMA` y `AJUSTE`.

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/inventory?status=&q=&includeInactive=&page=&pageSize=` | A I | Stock actual por ingrediente (orden por nombre) con `minStock` y `status`: `SIN_STOCK` (stock 0), `BAJO` (stock ≤ mínimo, BR-23) u `OK`. `status` filtra por estado, `q` busca por nombre y por defecto solo salen los activos (`includeInactive=true` incluye los desactivados). La respuesta añade `summary` (`ok`, `low`, `empty`) calculado sin el filtro `status` | ✅ |
| GET | `/inventory/:ingredientId/movements?page=&pageSize=` | A I | Kardex paginado, del más reciente al más antiguo, con `balanceAfter` (saldo tras cada movimiento). `404` si el ingrediente no existe | ✅ |
| POST | `/inventory/movements` | A I | Registrar `SALIDA_MERMA` o `AJUSTE`. `201` con `{ movement, item, alertsTriggered }`. `400` si falta `reason` en un `AJUSTE` (BR-20), la cantidad es 0, la merma viene en negativo o la unidad no es de la familia del ingrediente (BR-04). `404` si el ingrediente no existe. `409` si está desactivado (BR-45). Si dejaría el stock en negativo → `422` `BR-21b` y no se guarda nada | ✅ |

`quantity` es un string decimal (BR-02) en `unit` (por defecto la unidad base del ingrediente; el motor la convierte, BR-04). En `SALIDA_MERMA` se indica lo perdido en positivo y se guarda restando; en `AJUSTE` el signo manda (`+` sobra, `-` falta). `reason` es opcional en la merma (queda "Merma") y obligatorio en el ajuste. El saldo nunca baja de 0 (BR-21b): el servidor bloquea la fila del ingrediente dentro de la transacción, así que dos solicitudes simultáneas sobre el mismo ingrediente no pueden dejarlo en negativo.

```json
// POST /inventory/movements  (AJUSTE: faltaban 350 g en el conteo)
{ "ingredientId": "77…", "type": "AJUSTE", "quantity": "-350", "reason": "Conteo físico del lunes" }
// POST /inventory/movements  (merma de 0.5 kg → se guardan -500 g)
{ "ingredientId": "77…", "type": "SALIDA_MERMA", "quantity": "0.5", "unit": "KG", "reason": "Se echó a perder" }

// 201
{
  "movement": { "id": "e1…", "ingredientId": "77…", "type": "AJUSTE", "quantityBase": "-350.000",
                "balanceAfter": "650.000", "reason": "Conteo físico del lunes", "purchaseId": null,
                "orderLineId": null, "createdById": "u1…", "occurredAt": "2026-12-08T19:01:40Z" },
  "item": { "ingredientId": "77…", "name": "Cebolla", "category": "Verduras", "baseUnit": "G",
            "active": true, "stock": "650.000", "minStock": "500.000", "status": "OK" },
  "alertsTriggered": []
}

// 422 (BR-21b): pedir más de lo que hay no cambia nada
{ "error": { "code": "BUSINESS_RULE", "message": "El stock no alcanza: el movimiento dejaría el inventario por debajo de 0 (BR-21b).",
    "details": [{ "rule": "BR-21b", "ingredient": "Cebolla", "ingredientId": "77…", "required": "1500.000", "available": "1000.000", "unit": "G" }] } }
```

Para quien implemente las órdenes: `recordStockMovements` (`apps/api/src/modules/inventory/service.ts`) registra varias salidas `SALIDA_PREPARACION` (con `orderLineId`) **todas o ninguna** y responde el mismo `422` `BR-21b`, con un elemento en `details` por cada ingrediente que falta. Su opción `withinTransaction` ejecuta una escritura extra en la misma transacción, después de guardar los movimientos y antes del commit (si lanza, se revierte todo): así el paso a cocina cambia la línea a `EN_COCINA` junto con su salida (AC-S4-03).

### Alertas (S2)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/alerts?status=ACTIVA&type=STOCK_BAJO&page=1&pageSize=20` | A, I (solo stock) | Lista paginada, la más reciente primero. Filtros opcionales `status` (`ACTIVA` o `RESUELTA`) y `type` (`MARGEN_BAJO` o `STOCK_BAJO`). Cada elemento: `{ id, type, status, dishId, ingredientId, targetName, message, observedValue, threshold, triggeredAt, resolvedAt, emailSent }` (`emailSent` solo lo recibe ADMIN); `observedValue` y `threshold` van como string (margen en % con 1 decimal, stock con 3). INVENTARIO solo recibe las de stock (BR-42), también con `type=MARGEN_BAJO` (lista vacía); RRHH → `403`. Valores de filtro inválidos → `400` | ✅ |
| GET | `/alerts/count` | A I | `{ "active": 3 }`: las activas **visibles para el rol**, igual que el total de `GET /alerts?status=ACTIVA` (AC-S2-07). RRHH → `403` | ✅ |

Las alertas no se crean ni se editan a mano: las genera y las resuelve el sistema tras cada escritura confirmada.

- **Cuándo se evalúan.** Margen (BR-22): al registrar una compra o cambiar la merma de un ingrediente que usa el plato, al cambiar el precio de venta, la receta o el estado del plato, y al cambiar el margen mínimo en `PUT /settings`. Stock (BR-23): al crear el ingrediente (nace con stock 0, así que con mínimo 0 o más ya nace con su alerta, igual que en la semilla), tras una compra, un movimiento manual o de preparación, y al cambiar el stock mínimo o desactivar el ingrediente. `POST /dishes` también evalúa, pero un plato nuevo nace inactivo y sin receta (BR-12): no genera alerta hasta que se activa.
- **Activar y resolver.** Margen: se activa con margen **menor** que el mínimo (comparado sin redondear) y se resuelve con margen **igual o mayor**; un plato desactivado resuelve su alerta y uno con costo incompleto no activa ni resuelve nada (BR-08). Stock: se activa con stock **menor o igual** al mínimo y se resuelve cuando lo **supera**; un ingrediente desactivado resuelve la suya. Con la alerta activa solo se actualizan `observedValue` y `message`: no se duplica ni se vuelve a enviar correo (BR-24).
- **Correo (BR-25).** Al activarse se envía **un** correo a `settings.alertEmailTo` (SMTP con Nodemailer, variables `SMTP_*`, timeouts de 3 s) **en segundo plano, después de responder**: un SMTP lento o caído nunca retrasa la operación. `emailSent` pasa a `true` cuando el envío termina; si falla, el fallo se registra sin datos sensibles y queda en `false` (no se reintenta). Una evaluación que activa varias alertas a la vez (p. ej. subir el margen mínimo) manda **un solo correo resumen**.
- **Limitación conocida.** Cada evaluación lee el estado y escribe la alerta sin una transacción que las una: una operación simultánea puede dejar la alerta un instante desfasada. La unicidad sí está garantizada por el índice único parcial (BR-24) y el siguiente evento sobre el mismo objeto la corrige.
- **`alertsTriggered`.** Las respuestas de `POST /ingredients/:id/purchases`, `PATCH /ingredients/:id` y `POST /inventory/movements` listan las alertas **activadas** por esa operación: `{ id, type, status, dishId?, ingredientId?, emailSent }`. Las resueltas no se listan. `emailSent` va siempre en `false` (el correo sale después de responder: pendiente). También lo informan `POST /ingredients` (alertas del ingrediente recién creado) y las órdenes. Se filtran por rol: INVENTARIO nunca recibe alertas de margen (BR-42).

### RRHH (S3)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/employees` | A R | Lista paginada por nombre; filtros `active=true\|false` y `q` (nombre o cargo, sin tildes) | ✅ |
| POST | `/employees` | A R | Crear. `payType` `FIJO` exige `monthlySalary` y `POR_HORA` exige `hourlyRate` (el otro monto se rechaza, BR-26) → `201` | ✅ |
| GET | `/employees/:id` | A R | Detalle | ✅ |
| PATCH | `/employees/:id` | A R | Editar o desactivar. El tipo de pago no se edita. No se borra: se desactiva (BR-45) | ✅ |
| GET | `/employees/:id/work-logs?month=2026-12` | A R | Jornadas del mes (`month` obligatorio) con `totalHours` | ✅ |
| POST | `/employees/:id/work-logs` | A R | `{ "workDate": "2026-12-08", "hours": "8.5" }` (BR-27) → `201` | ✅ |
| DELETE | `/work-logs/:id` | A R | Corregir un registro equivocado → `204` | ✅ |
| GET | `/payroll?month=2026-12` | A R | Costo de personal por empleado, cargas y total (BR-28/29; `month` obligatorio) | ✅ |

Notas:

- **Permisos (BR-42).** Todo el módulo exige `hr`: ADMIN y RRHH leen y escriben; INVENTARIO recibe `403`.
- **Jornadas (BR-27, AC-S3-01).** Solo los empleados `POR_HORA` registran horas: uno de salario fijo → `400` (`path = "employeeId"`, BR-26). `hours` es un decimal > 0 y ≤ 24 con hasta 3 decimales (`400`, `details[].path = "hours"`); una `workDate` posterior a hoy, anterior a la fecha de ingreso o posterior a la de salida del empleado → `400` (`path = "workDate"`, mensaje con BR-27); un segundo registro del mismo empleado y día → `409`. "Hoy" es el día de calendario de **Panamá** (`America/Panama`), no el de UTC. Un empleado desactivado sigue recibiendo horas de su período laboral (ingreso a salida, inclusive).
- **Desactivar (BR-45).** `PATCH { "active": false }` sin `terminatedAt` fija la salida en **hoy** (o en el ingreso, si es posterior): los meses pasados no cambian y los siguientes ya no lo cuentan. `{ "active": true }` la borra **solo si la salida es hoy o futura** (America/Panama): una salida que ya pasó responde `400` (`path = "active"`, «registra un nuevo ingreso») para no reescribir la planilla de los meses intermedios (BR-45). `terminatedAt` no puede ser anterior a `hiredAt` (`400`). Cambiar `hiredAt` o `terminatedAt` responde `400` (`path = "hiredAt"` o `"terminatedAt"`) si deja jornadas fuera del nuevo período (BR-27). **Limitación (BR-26):** el salario o la tarifa viven en el empleado, sin historial: editarlos recalcula también la planilla de los meses pasados. Un empleado de salario fijo no acepta `hourlyRate` y uno por hora no acepta `monthlySalary` (`400`).
- **Planilla (BR-28, BR-29).** Salario fijo = `monthlySalary × activeDays ÷ daysInMonth` (ingreso y salida cuentan como días activos); por hora = `hours × hourlyRate`. Sobre la planilla se aplican las cargas de `/settings` (por defecto CSS 13.25 %, seguro educativo 1.50 %, riesgo profesional 2.10 %). Solo aparecen los empleados con algún día en nómina o con horas ese mes; uno desactivado sin fecha de salida no suma su salario fijo. Todo se calcula con decimal exacto y se redondea a 2 decimales solo al serializar (BR-02), así que la suma de las cargas redondeadas puede diferir un centavo de `contributions.total`. Por la misma razón, la suma de los `cost` de las líneas puede diferir un centavo de `subtotal` (cada línea se redondea por separado; el subtotal se calcula con el decimal exacto antes de redondear).

```json
// GET /payroll?month=2026-12  (caso de referencia AC-S3-02: planilla $5,600.00 → cargas $943.60 → total $6,543.60)
{
  "month": "2026-12", "daysInMonth": 31,
  "employees": [
    { "employeeId": "e1…", "fullName": "Marcela Ortega (demo)", "position": "Jefa de cocina", "payType": "FIJO",
      "monthlySalary": "900.00", "hourlyRate": null, "activeDays": 31, "hours": "0.000", "cost": "900.00" },
    { "employeeId": "e2…", "fullName": "Andrés Quintero (demo)", "position": "Mesero", "payType": "POR_HORA",
      "monthlySalary": null, "hourlyRate": "3.25", "activeDays": 31, "hours": "80.000", "cost": "260.00" }
  ],
  "subtotal": "1160.00",
  "contributions": {
    "css": { "pct": "13.25", "amount": "153.70" },
    "eduInsurance": { "pct": "1.50", "amount": "17.40" },
    "occupationalRisk": { "pct": "2.10", "amount": "24.36" },
    "total": "195.46"
  },
  "total": "1355.46"
}
```

### Gastos fijos (S3)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/fixed-expenses?month=2026-12` | A | Lista paginada con lo que cada gasto aporta al mes y el total del mes. Filtro `active`; `month` por defecto es el mes en curso | ✅ |
| POST | `/fixed-expenses` | A | Crear: `category`, `description`, `amount` (> 0), `periodicity`, `startsOn` y `endsOn` opcional → `201` | ✅ |
| PATCH | `/fixed-expenses/:id` | A | Editar o desactivar | ✅ |

Notas:

- **Permisos (BR-42).** Módulo `fixed_expenses`: solo ADMIN; RRHH e INVENTARIO reciben `403`.
- **Cálculo del mes (BR-30, AC-S3-03).** Cada gasto trae `monthAmount` (mensual = `amount`; anual = `amount ÷ 12`; fuera de vigencia = `"0.00"`) e `inForce`. La vigencia se mide por meses completos: un mes cuenta entero si `startsOn`…`endsOn` toca alguno de sus días. `monthTotal` suma **todos** los gastos, no solo los de la página. No hay otro endpoint para este total: el costo operativo (BR-31) lo tomará de este mismo cálculo (`domain/opex/fixed-expenses.ts`).
- **Desactivar (BR-45).** `PATCH { "active": false }` sin `endsOn` lo fija en **hoy** (o en el inicio, si es posterior): los meses pasados conservan su costo y los siguientes no lo cuentan. `{ "active": true }` lo borra **solo si el fin es hoy o futuro** (America/Panama); si ya pasó → `400` (`path = "active"`, «registra un nuevo gasto») para no reescribir meses pasados (BR-45). **Limitación (BR-30):** el monto y la periodicidad viven en el gasto, sin historial: editarlos recalcula también los meses pasados. Un gasto desactivado sin fecha de fin no cuenta en ningún mes. `endsOn` no puede ser anterior a `startsOn` (`400`, `path = "endsOn"`).
- **Decimales (BR-02).** `amount` y `monthAmount` viajan como string con 2 decimales; el doceavo de un gasto anual se calcula exacto y se redondea solo al serializar.

```json
// GET /fixed-expenses?month=2026-12
{
  "data": [
    { "id": "g1…", "category": "ALQUILER", "description": "Alquiler del local", "amount": "1200.00",
      "periodicity": "MENSUAL", "startsOn": "2026-01-01", "endsOn": null, "active": true,
      "monthAmount": "1200.00", "inForce": true },
    { "id": "g2…", "category": "OTROS", "description": "Licencia anual del sistema de caja (ficticia)", "amount": "240.00",
      "periodicity": "ANUAL", "startsOn": "2026-01-01", "endsOn": null, "active": true,
      "monthAmount": "20.00", "inForce": true }
  ],
  "page": 1, "pageSize": 20, "total": 2, "month": "2026-12", "monthTotal": "1220.00"
}
```

### Órdenes (S4)

Ciclo de cada línea (BR-21a): `TOMADA` → `EN_COCINA` → `FACTURADA`; `TOMADA` → `CANCELADA` (sin movimiento de inventario); `EN_COCINA` → `PERDIDA` (con motivo; el inventario no vuelve). **El inventario sale al pasar a `EN_COCINA`** (BR-21).

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/orders?status=&page=&pageSize=` | A I | Órdenes con sus líneas y estados (vista de cocina), paginadas, de la más reciente a la más antigua; `status` = `ABIERTA` o `CERRADA` | ✅ |
| GET | `/orders/:number` | A I | Detalle de la orden | ✅ |
| POST | `/orders` | A | Tomar una orden: `{ "tableLabel": "Mesa 4", "lines": [ { "dishId": "1a…", "portions": 2 } ] }` → `201`. Líneas en `TOMADA`, sin movimiento de inventario. Plato inactivo o con costo incompleto → `422` `BR-36`; inexistente → `400` | ✅ |
| POST | `/orders/:number/lines` | A | Agregar líneas `TOMADA` a una orden abierta → `201` (mismas reglas que al tomarla). Orden cerrada → `409` | ✅ |
| POST | `/orders/:number/send-to-kitchen` | A I | `{ "lineIds": [...] }` o `{}` (todas las `TOMADA`): pasa a `EN_COCINA`, congela precio y costo (BR-35), crea `SALIDA_PREPARACION` por consumo bruto (BR-21) **en la misma transacción** y avisa a las alertas de stock. Si algún ingrediente no alcanza → `422` `BR-21b` y ninguna línea cambia | ✅ |
| POST | `/orders/:number/lines/:lineId/cancel` | A | Solo desde `TOMADA` → `CANCELADA`; sin movimiento. Desde otro estado → `422` `BR-21a` | ✅ |
| POST | `/orders/:number/lines/:lineId/loss` | A I | Solo desde `EN_COCINA` → `PERDIDA` con `{ "reason": "CLIENTE_SE_FUE", "note": "…" }`; el inventario no vuelve. Desde otro estado → `422` `BR-21a` | ✅ |

Notas:

- **Permisos (BR-42).** Ver órdenes, pasar a cocina y marcar pérdida es del módulo `kitchen` (A, I); tomar, agregar líneas y cancelar, de `orders` (solo A). INVENTARIO no recibe `unitPrice` en las líneas (precio de venta, AC-AUTH-04); sí el costo congelado.
- **Platos ordenables (BR-36).** Al tomar la orden, al agregar líneas y otra vez al pasar a cocina se exige que cada plato esté activo con costo completo. El `422` trae un elemento por plato: `{ "rule": "BR-36", "dishId", "dish", "problem": "INACTIVO" | "COSTO_INCOMPLETO", "missing": ["Chile habanero"], "message" }`. Un `dishId` que no existe es un dato inválido: `400` con `path = "lines.<i>.dishId"`.
- **Porciones.** Entero de 1 a 99; de 1 a 50 líneas por solicitud; `tableLabel` de 1 a 40 caracteres.
- **Paso a cocina (BR-21, BR-21b, BR-35).** `unitPrice` es el precio de venta vigente y `unitCost` el costo vigente del plato (BR-13), guardado con 6 decimales (`numeric(14,6)`) y serializado con 2. Cada línea genera una `SALIDA_PREPARACION` por ingrediente de su receta (`neta ÷ (1 − merma) × porciones`, redondeada a 3 decimales) con su `orderLineId`. Se reutiliza `recordStockMovements`: el servidor bloquea los ingredientes y la orden dentro de la transacción, así que dos envíos simultáneos nunca dejan el stock negativo ni descuentan dos veces la misma línea (el segundo responde `422` `BR-21a`). Enviar una línea que no está `TOMADA`, o una orden sin líneas `TOMADA`, → `422` `BR-21a`. Una línea que no es de la orden → `404`.
- **Pérdida (BR-21a).** `reason` es obligatorio (`400` con `path = "reason"`): `CLIENTE_SE_FUE`, `CAMBIO_DE_PLATO`, `NO_PAGO`, `DEVOLUCION` u `OTRO` (este exige `note`). `FACTURA_ANULADA` lo pone solo la anulación de una factura.
- **Cierre de la orden.** La orden pasa a `CERRADA` (con `closedAt`) cuando todas sus líneas están `FACTURADA`, `CANCELADA` o `PERDIDA`; cerrada no admite líneas nuevas.

```json
// POST /orders/1043/send-to-kitchen   { "lineIds": ["l1…"] }  → 200
{
  "number": 1043, "tableLabel": "Mesa 4", "status": "ABIERTA",
  "openedAt": "2026-12-08T18:52:03Z", "closedAt": null, "invoiceNumber": null,
  "lines": [
    { "id": "l1…", "dishId": "1a…", "name": "Ropa vieja", "portions": 2, "status": "EN_COCINA",
      "unitPrice": "7.50", "unitCost": "2.71", "sentToKitchenAt": "2026-12-08T19:01:40Z",
      "lossReason": null, "lossNote": null },
    { "id": "l2…", "dishId": "3c…", "name": "Sancocho", "portions": 1, "status": "TOMADA",
      "unitPrice": null, "unitCost": null, "sentToKitchenAt": null, "lossReason": null, "lossNote": null }
  ],
  "alertsTriggered": []
}

// 422 (BR-21b): no alcanza la cebolla; ninguna línea pasa a cocina
{ "error": { "code": "BUSINESS_RULE", "message": "El stock no alcanza: el movimiento dejaría el inventario por debajo de 0 (BR-21b).",
    "details": [{ "rule": "BR-21b", "ingredient": "Cebolla", "ingredientId": "77…", "required": "1040.000", "available": "1000.000", "unit": "G" }] } }
```

### Facturación simulada (S4)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| POST | `/orders/:number/invoice` | A | Emitir la factura con las líneas `EN_COCINA` de la orden (pasan a `FACTURADA` y la orden se cierra) → `201`. No mueve inventario. Impuesto según BR-34 | ✅ |
| GET | `/invoices?from=&to=&status=&page=&pageSize=` | A | Lista paginada (sin líneas), de la más reciente a la más antigua. `from`/`to` son días de Panamá sobre `issuedAt`; `status` = `EMITIDA` o `ANULADA` | ✅ |
| GET | `/invoices/:number` | A | Detalle con líneas | ✅ |
| POST | `/invoices/:number/void` | A | Anular con `{ "reason": "..." }`: no devuelve inventario; las líneas pasan a `PERDIDA` (`FACTURA_ANULADA`, con el motivo como nota) y la factura sale de las ventas (BR-37). Ya anulada → `422` `BR-37` | ✅ |

Notas:

- **Permisos (BR-42).** Todo el módulo `invoicing`: solo ADMIN.
- **Qué se factura (BR-34).** Todas las líneas `EN_COCINA` de la orden. Como una orden tiene a lo sumo una factura emitida (índice único parcial), no se factura mientras quede alguna línea `TOMADA`: hay que pasarla a cocina o cancelarla (`422` `BR-34`). Sin líneas en cocina (orden ya facturada o solo con canceladas/perdidas) → `422` `BR-34`. Las canceladas y perdidas no se cobran.
- **Totales (BR-02, BR-34, BR-35).** `lineSubtotal = porciones × unitPrice` congelado; `subtotal = Σ lineSubtotal`; con `sellsAlcohol = false` la tasa aplicada es `0.00` (comida exenta, `taxExempt: true`); si es `true`, la `taxRatePct` de `/settings` (7 % por defecto). `taxAmount = subtotal × tasa ÷ 100` redondeado una sola vez a centavos (half-up) y `total = subtotal + taxAmount`. La factura guarda la tasa aplicada: cambiar `/settings` después no la altera. Cada línea guarda además el costo congelado exacto (`unit_cost`, `line_cost` en `numeric(14,6)`) para la ganancia y las pérdidas; la respuesta muestra `unitCost` con 2 decimales.
- **Anulación (BR-37).** `reason` obligatorio, de 1 a 200 caracteres (`400`). `voidedAt` es el momento de la anulación. La orden sigue `CERRADA` y su `invoiceNumber` vuelve a `null`.

```json
// POST /orders/1043/invoice → 201
{
  "number": 877, "orderNumber": 1043, "tableLabel": "Mesa 4", "issuedAt": "2026-12-08T19:25:12Z", "status": "EMITIDA",
  "lines": [
    { "orderLineId": "l1…", "dishId": "1a…", "name": "Ropa vieja", "portions": 2, "unitPrice": "7.50", "unitCost": "2.71", "lineSubtotal": "15.00" },
    { "orderLineId": "l2…", "dishId": "3c…", "name": "Sancocho", "portions": 1, "unitPrice": "5.00", "unitCost": "0.12", "lineSubtotal": "5.00" }
  ],
  "subtotal": "20.00", "taxRatePct": "0.00", "taxExempt": true, "taxAmount": "0.00", "total": "20.00",
  "legend": "Documento simulado, sin valor fiscal", "voidReason": null, "voidedAt": null
}
```

> Con `sellsAlcohol: true` y la tasa por defecto, el mismo ejemplo daría `taxRatePct` "7.00", `taxExempt` false, `taxAmount` "1.40" y `total` "21.40".

### Dashboard y reportes (S3/S4)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/reports/operating-cost?month=2026-12` | A | Costo operativo desglosado (O3, BR-31/32) | ✅ |
| GET | `/reports/profitability?from=2026-12-01&to=2026-12-31&limit=5` | A | Platos más y menos rentables (O5, BR-38/39) | ✅ |
| GET | `/reports/dashboard?month=2026-12` | A | Resumen: costo operativo, ventas, ganancia, pérdidas, alertas activas, series para las gráficas | ✅ |
| GET | `/reports/losses?from=&to=` | A | Pérdidas por motivo y por plato (BR-38b). Ver nota abajo | ✅ |
| GET | `/reports/profitability/export?format=xlsx\|pdf&from=&to=` | A | Archivo descargable (BR-40) | ✅ |
| GET | `/reports/operating-cost/export?format=xlsx\|pdf&month=` | A | Archivo descargable | ✅ |

**Pérdidas (BR-38b, AC-S4-10).** `from` y `to` son obligatorios (días de Panamá, ambos incluidos; `to` anterior a `from` → `400`). Suma, para las líneas `PERDIDA` cuya `sentToKitchenAt` cae en el periodo (el momento del consumo, BR-21), `porciones × costo congelado`, agrupado por motivo (incluye `FACTURA_ANULADA`) y por plato, de mayor a menor costo. Es un dato aparte: no forma parte del costo operativo (BR-32). Lo implementó `facturacion` en `modules/orders` (`createLossReportRouter`), con `domain/orders/losses.ts`, para que `reportes` lo reutilice en el dashboard.

```json
// GET /reports/losses?from=2026-12-01&to=2026-12-31
{
  "from": "2026-12-01", "to": "2026-12-31", "portions": 5, "total": "10.96",
  "byReason": [
    { "reason": "FACTURA_ANULADA", "portions": 3, "cost": "5.54" },
    { "reason": "NO_PAGO", "portions": 2, "cost": "5.42" }
  ],
  "byDish": [
    { "dishId": "1a…", "name": "Ropa vieja", "portions": 4, "cost": "10.84" },
    { "dishId": "3c…", "name": "Sancocho", "portions": 1, "cost": "0.12" }
  ]
}
```

```json
// GET /reports/operating-cost?month=2026-12
{
  "month": "2026-12",
  "ingredients": "4820.35",
  "payroll": {
    "base": "5600.00",
    "burden": { "cssPct": "13.25", "eduInsurancePct": "1.50", "occupationalRiskPct": "2.10", "totalPct": "16.85", "amount": "943.60" },
    "total": "6543.60"
  },
  "fixedExpenses": "2150.00",
  "total": "13513.95",
  "breakdownPct": { "ingredients": "35.7", "payroll": "48.4", "fixedExpenses": "15.9" },
  "info": { "purchasesInMonth": "5310.80", "salesWithoutTax": "15890.00", "losses": "86.40" }
}
```

Las exportaciones responden con `Content-Type` `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` o `application/pdf` y `Content-Disposition: attachment; filename="rentabilidad-2026-12.xlsx"`.

**Reglas de los reportes (S4, `reportes` y `exportacion`).**

- Todos son del módulo `dashboard_reports`: solo ADMIN (BR-42); INVENTARIO y RRHH reciben `403`.
- `month` es opcional (por defecto, el mes en curso en Panamá); `from`/`to` de la rentabilidad y de su exportación son obligatorios (días de Panamá, ambos incluidos; `to` anterior a `from` → `400`). `limit` (1 a 50, por defecto 5) es cuántos platos trae cada extremo del ranking. `format` es `xlsx` o `pdf`.
- Las ventas son las líneas de facturas `EMITIDA` cuya emisión cae en el periodo; las anuladas no cuentan (BR-38). Los costos y precios son los congelados en la línea (BR-35).
- **Costo operativo (BR-31, BR-32).** `ingredients` = Σ `porciones × costo congelado` de las ventas del mes; `payroll.total` es el `total` de `GET /payroll?month=` y `fixedExpenses` es el `monthTotal` de `GET /fixed-expenses?month=` (el servicio llama a los mismos cálculos, AC-S3-04). Cada componente se redondea a 2 decimales (half-up) y `total` es la suma de lo mostrado; `breakdownPct` son porcentajes de 1 decimal sobre ese total. `info.purchasesInMonth` (compras del mes) y `info.losses` (BR-38b) son datos aparte: no forman parte del costo.
- **Rentabilidad (BR-38, BR-39).** `dishes` trae todos los platos vendidos de mayor a menor **ganancia total** (ingreso − costo, no margen); empate por nombre. `mostProfitable` son los primeros `limit` y `leastProfitable` los últimos `limit` de los que quedan, del menos rentable hacia arriba (con pocos platos ninguno aparece en las dos listas). `marginPct` = ganancia / ingreso (1 decimal; `null` si el ingreso es 0). Las ganancias se calculan sobre los valores exactos y luego se redondean, así que `profit` puede diferir en 0.01 de `revenue − cost` mostrados.
- **Dashboard.** Una sola respuesta con `operatingCost` (igual a `/reports/operating-cost`), `sales` (`invoices`, `portions`, `revenue`, `cost`, `profit`, `marginPct` y `operatingResult` = ventas sin impuesto − costo operativo total), `losses` (como `/reports/losses` del mes, sin `from`/`to`), `mostProfitable` y `leastProfitable` (5 platos), `alerts` (`active` = total de alertas activas y `items` = las 5 más recientes) y `series.salesByDay` (un punto por día del mes, con 0 en los días sin ventas) para las gráficas.
- **Exportación (BR-40, AC-S4-07).** Los archivos se arman desde los mismos objetos que devuelve el JSON, sin recalcular: el xlsx guarda los montos como números con formato de 2 decimales; el PDF los muestra con separador de miles. Nombre: `rentabilidad-2026-12.xlsx` si el periodo es un mes completo, `rentabilidad-2026-12-05_a_2026-12-20.pdf` si no; `costo-operativo-2026-12.pdf`. `Cache-Control: no-store`. Excepción a BR-02: el xlsx guarda los montos como número de Excel (`Number()` sobre el texto ya redondeado por la API, sin cálculos propios), para que se puedan sumar; el PDF los muestra como texto. Los nombres de plato se escriben como texto, nunca como fórmula. Ambos archivos traen al pie la nota de que cada monto se redondea por separado, y el PDF repite el encabezado de la tabla al pasar de página.

```json
// GET /reports/profitability?from=2026-12-01&to=2026-12-31&limit=1
{
  "from": "2026-12-01", "to": "2026-12-31", "limit": 1,
  "invoices": 1, "portions": 3,
  "revenue": "20.00", "cost": "5.54", "profit": "14.46", "marginPct": "72.3",
  "dishes": [
    { "dishId": "1a…", "name": "Ropa vieja", "portions": 2, "revenue": "15.00", "cost": "5.42", "profit": "9.58", "marginPct": "63.9" },
    { "dishId": "3c…", "name": "Sancocho", "portions": 1, "revenue": "5.00", "cost": "0.12", "profit": "4.88", "marginPct": "97.6" }
  ],
  "mostProfitable": [ { "name": "Ropa vieja", "profit": "9.58" } ],
  "leastProfitable": [ { "name": "Sancocho", "profit": "4.88" } ]
}
```
