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
| IDs | UUID, salvo `invoices` (número consecutivo). |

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

| HTTP | `code` | Cuándo |
|------|--------|--------|
| 400 | `VALIDATION_ERROR` | Falla Zod |
| 401 | `UNAUTHENTICATED` | Falta el token o es inválido |
| 403 | `FORBIDDEN` | El rol no tiene permiso (BR-43) |
| 404 | `NOT_FOUND` | No existe el recurso |
| 409 | `CONFLICT` | Duplicado o violación de una regla de integridad (BR-45) |
| 422 | `BUSINESS_RULE` | Viola una regla de negocio; `details[0].rule` = `"BR-36"` |
| 500 | `INTERNAL` | Error inesperado (sin trazas en la respuesta) |

## 2. Endpoints

### Salud

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/health` | público | `{ "status": "ok", "db": "ok", "version": "0.1.0" }`; lo vigila Uptime Kuma | 📝 |

### Autenticación y usuarios (Base)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| POST | `/auth/login` | público | Devuelve el token y el usuario | 📝 |
| GET | `/auth/me` | A I R | Usuario actual | 📝 |
| GET | `/users` | A | Lista de usuarios | 📝 |
| POST | `/users` | A | Crear un usuario | 📝 |
| PATCH | `/users/:id` | A | Editar, cambiar el rol o desactivar | 📝 |
| GET | `/settings` | A | Configuración | 📝 |
| PUT | `/settings` | A | Actualizar el margen mínimo, el impuesto, las cargas y el correo de alertas | 📝 |

```bash
curl -X POST http://localhost:3006/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@demo.local","password":"<de .env.example>"}'
```

```json
{
  "token": "eyJhbGciOi...",
  "expiresIn": "8h",
  "user": { "id": "5b1c…", "email": "admin@demo.local", "fullName": "Admin Demo", "role": "ADMIN" }
}
```

### Ingredientes y compras (S1)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/ingredients` | A I | Lista con costo vigente, stock, merma con su origen (`wastePct`, `wasteOrigin`) y banderas (`missingPrice`, `belowMinStock`) | 📝 |
| POST | `/ingredients` | A I | Crear. Con `wasteReferenceKey` prellena la merma de referencia; con `wastePct` explícito queda `PERSONALIZADA` (BR-11) | 📝 |
| GET | `/waste-references` | A I | Catálogo de merma de referencia (clave, nombre, unidad base, %, origen) para el formulario ([MERMA.md](MERMA.md)) | 📝 |
| GET | `/ingredients/:id` | A I | Detalle | 📝 |
| PATCH | `/ingredients/:id` | A I | Editar (la merma dispara el recálculo, BR-15) o desactivar | 📝 |
| GET | `/ingredients/:id/purchases` | A I | Historial de precios (BR-07) | 📝 |
| POST | `/ingredients/:id/purchases` | A I | Registrar una compra: actualiza el costo vigente y el stock, y reevalúa las alertas (O2) | 📝 |

```bash
curl -X POST http://localhost:3006/api/v1/ingredients/9f2e…/purchases \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"purchasedAt":"2026-12-08","quantity":"5","unit":"KG","totalPrice":"47.50","supplier":"Mercado de Abastos"}'
```

```json
{
  "purchase": { "id": "c41a…", "unitCostBase": "0.009500", "unit": "KG", "quantity": "5.000", "totalPrice": "47.50" },
  "ingredient": { "id": "9f2e…", "name": "Carne de res", "currentUnitCost": "0.009500", "effectiveUnitCost": "0.010556", "stock": "7250.000", "baseUnit": "G" },
  "affectedDishes": [
    { "id": "1a…", "name": "Ropa vieja", "cost": "3.42", "margin": "54.4", "belowMinMargin": false },
    { "id": "2b…", "name": "Bistec picado", "cost": "4.10", "margin": "26.8", "belowMinMargin": true }
  ],
  "alertsTriggered": [{ "id": "a7…", "type": "MARGEN_BAJO", "dishId": "2b…" }]
}
```

### Platos y recetas (S1)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/dishes` | A I | Lista con `cost`, `salePrice`, `grossProfit`, `margin`, `costStatus` (`COMPLETO` / `INCOMPLETO`), `belowMinMargin`. **I** no recibe precio ni margen (BR-42). | 📝 |
| POST | `/dishes` | A | Crear (nombre, categoría, precio) | 📝 |
| GET | `/dishes/:id` | A I | Detalle con el desglose del costo por línea (O1) | 📝 |
| PATCH | `/dishes/:id` | A | Editar el precio o desactivar | 📝 |
| PUT | `/dishes/:id/recipe` | A I | Reemplazar la receta completa | 📝 |

```bash
curl http://localhost:3006/api/v1/dishes/1a… -H "Authorization: Bearer $TOKEN"
```

```json
{
  "id": "1a…", "name": "Ropa vieja", "category": "Platos fuertes",
  "salePrice": "7.50", "cost": "3.42", "grossProfit": "4.08", "margin": "54.4",
  "minMargin": "30.0", "belowMinMargin": false, "costStatus": "COMPLETO", "suggestedPrice": "4.89",
  "lines": [
    { "ingredientId": "9f2e…", "name": "Carne de res", "netQuantity": "250.000", "baseUnit": "G",
      "unitCost": "0.009500", "wastePct": "10.00", "wasteOrigin": "PERSONALIZADA", "effectiveUnitCost": "0.010556", "lineCost": "2.64" },
    { "ingredientId": "77…", "name": "Cebolla", "netQuantity": "60.000", "baseUnit": "G",
      "unitCost": "0.001200", "wastePct": "12.00", "wasteOrigin": "REFERENCIA", "effectiveUnitCost": "0.001364", "lineCost": "0.08" }
  ],
  "missing": []
}
```

> El ejemplo muestra 2 de las líneas de la receta; `cost` es la suma de todas.

### Inventario (S2)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/inventory` | A I | Stock actual por ingrediente y estado frente al mínimo | 📝 |
| GET | `/inventory/:ingredientId/movements` | A I | Kardex | 📝 |
| POST | `/inventory/movements` | A I | Registrar `SALIDA_MERMA` o `AJUSTE` (con `reason`). Las entradas van por las compras y las ventas son automáticas. | 📝 |

```json
// POST /inventory/movements
{ "ingredientId": "77…", "type": "AJUSTE", "quantityBase": "-350", "reason": "Conteo físico del lunes" }
```

### Alertas (S2)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/alerts?status=ACTIVA` | A, I (solo stock) | Lista de alertas | 📝 |
| GET | `/alerts/count` | A I | `{ "active": 3 }` para el contador de la navegación | 📝 |

### RRHH (S3)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET / POST | `/employees` | A R | Listar y crear | 📝 |
| GET / PATCH | `/employees/:id` | A R | Detalle, editar o desactivar | 📝 |
| GET | `/employees/:id/work-logs?month=2026-12` | A R | Horas del mes | 📝 |
| POST | `/employees/:id/work-logs` | A R | `{ "workDate": "2026-12-08", "hours": "8.5" }` (BR-27) | 📝 |
| DELETE | `/work-logs/:id` | A R | Corregir un registro equivocado | 📝 |
| GET | `/payroll?month=2026-12` | A R | Costo de personal por empleado y total (BR-28/29) | 📝 |

### Gastos fijos (S3)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET / POST | `/fixed-expenses` | A | Listar y crear | 📝 |
| PATCH | `/fixed-expenses/:id` | A | Editar o desactivar | 📝 |

### Facturación simulada (S4)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/invoices?from=&to=&status=` | A | Lista paginada | 📝 |
| POST | `/invoices` | A | Emitir: congela el precio y el costo y descuenta el inventario (BR-34 a BR-36) | 📝 |
| GET | `/invoices/:number` | A | Detalle | 📝 |
| POST | `/invoices/:number/void` | A | Anular con `{ "reason": "..." }` (BR-37) | 📝 |

```json
// POST /invoices
{ "lines": [ { "dishId": "1a…", "portions": 2 }, { "dishId": "3c…", "portions": 1 } ] }
```

```json
// 201
{
  "number": 1043, "issuedAt": "2026-12-08T19:05:12Z", "status": "EMITIDA",
  "lines": [
    { "dishId": "1a…", "name": "Ropa vieja", "portions": 2, "unitPrice": "7.50", "unitCost": "3.42", "lineSubtotal": "15.00" },
    { "dishId": "3c…", "name": "Sancocho", "portions": 1, "unitPrice": "5.00", "unitCost": "1.85", "lineSubtotal": "5.00" }
  ],
  "subtotal": "20.00", "taxRatePct": "7.00", "taxAmount": "1.40", "total": "21.40",
  "legend": "Documento simulado, sin valor fiscal",
  "alertsTriggered": []
}
```

### Dashboard y reportes (S3/S4)

| Método | Ruta | Rol | Descripción | Estado |
|--------|------|-----|-------------|--------|
| GET | `/reports/operating-cost?month=2026-12` | A | Costo operativo desglosado (O3, BR-31/32) | 📝 |
| GET | `/reports/profitability?from=2026-12-01&to=2026-12-31&limit=5` | A | Platos más y menos rentables (O5, BR-38/39) | 📝 |
| GET | `/reports/dashboard?month=2026-12` | A | Resumen: costo operativo, ventas, ganancia, alertas activas, series para las gráficas | 📝 |
| GET | `/reports/profitability/export?format=xlsx\|pdf&from=&to=` | A | Archivo descargable (BR-40) | 📝 |
| GET | `/reports/operating-cost/export?format=xlsx\|pdf&month=` | A | Archivo descargable | 📝 |

```json
// GET /reports/operating-cost?month=2026-12
{
  "month": "2026-12",
  "ingredients": "4820.35",
  "payroll": { "base": "5600.00", "burdenPct": "0.00", "burden": "0.00", "total": "5600.00" },
  "fixedExpenses": "2150.00",
  "total": "12570.35",
  "breakdownPct": { "ingredients": "38.3", "payroll": "44.5", "fixedExpenses": "17.1" },
  "info": { "purchasesInMonth": "5310.80", "salesWithoutTax": "15890.00" }
}
```

Las exportaciones responden con `Content-Type` `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` o `application/pdf` y `Content-Disposition: attachment; filename="rentabilidad-2026-12.xlsx"`.
