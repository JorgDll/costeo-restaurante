import type { Role } from "@costeo/shared";

/**
 * Esperados de IT-AUTH-02 escritos a mano desde la tabla BR-42 de
 * BUSINESS_RULES.md, a propósito independientes de `PERMISSION_MATRIX` y
 * `hasPermission`: si alguien cambia la matriz por error, esta tabla lo delata.
 * Estado esperado: 403 = rol sin permiso; "pasa" = la autorización lo deja
 * llegar al handler (no 401/403).
 */
export interface ExpectedCase {
  role: Role;
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  expected: 403 | "pasa";
}

const endpointsSoloAdmin: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/users" },
  { method: "post", path: "/api/v1/users" },
  { method: "patch", path: "/api/v1/users/:id" },
  { method: "get", path: "/api/v1/settings" },
  { method: "put", path: "/api/v1/settings" },
];

/** Ingredientes y compras: ADMIN e INVENTARIO escriben, RRHH no entra (BR-42). */
const endpointsIngredientes: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/ingredients" },
  { method: "post", path: "/api/v1/ingredients" },
  { method: "get", path: "/api/v1/ingredients/:id" },
  { method: "patch", path: "/api/v1/ingredients/:id" },
  { method: "delete", path: "/api/v1/ingredients/:id" },
  { method: "get", path: "/api/v1/ingredients/:id/purchases" },
  { method: "post", path: "/api/v1/ingredients/:id/purchases" },
  { method: "get", path: "/api/v1/waste-references" },
  { method: "get", path: "/api/v1/inventory" },
  { method: "get", path: "/api/v1/inventory/:id/movements" },
  { method: "post", path: "/api/v1/inventory/movements" },
];

/** Platos: leer el costo y editar la receta es de ADMIN e INVENTARIO; crear el plato y su precio, solo ADMIN (BR-42). */
const endpointsPlatosAmbos: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/dishes" },
  { method: "get", path: "/api/v1/dishes/:id" },
  { method: "put", path: "/api/v1/dishes/:id/recipe" },
];
const endpointsPlatosSoloAdmin: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "post", path: "/api/v1/dishes" },
  { method: "patch", path: "/api/v1/dishes/:id" },
];

/** Gastos fijos: solo ADMIN (BR-42). */
const endpointsGastosFijos: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/fixed-expenses" },
  { method: "post", path: "/api/v1/fixed-expenses" },
  { method: "patch", path: "/api/v1/fixed-expenses/:id" },
];

/** RRHH (empleados, jornadas, planilla): ADMIN y RRHH entran, INVENTARIO no (BR-42). */
const endpointsRrhh: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/employees" },
  { method: "post", path: "/api/v1/employees" },
  { method: "get", path: "/api/v1/employees/:id" },
  { method: "patch", path: "/api/v1/employees/:id" },
  { method: "get", path: "/api/v1/employees/:id/work-logs" },
  { method: "post", path: "/api/v1/employees/:id/work-logs" },
  { method: "delete", path: "/api/v1/work-logs/:id" },
  { method: "get", path: "/api/v1/payroll" },
];

/** Alertas: ADMIN e INVENTARIO leen (INVENTARIO solo las de stock, lo recorta el servicio); RRHH no (BR-42). */
const endpointsAlertas: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/alerts" },
  { method: "get", path: "/api/v1/alerts/count" },
];

/** Órdenes: tomar, ampliar y cancelar; facturas; pérdidas: solo ADMIN (BR-42). */
const endpointsVentasSoloAdmin: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "post", path: "/api/v1/orders" },
  { method: "post", path: "/api/v1/orders/:id/lines" },
  { method: "post", path: "/api/v1/orders/:id/lines/:id/cancel" },
  { method: "post", path: "/api/v1/orders/:id/invoice" },
  { method: "get", path: "/api/v1/invoices" },
  { method: "get", path: "/api/v1/invoices/:id" },
  { method: "post", path: "/api/v1/invoices/:id/void" },
  { method: "get", path: "/api/v1/reports/losses" },
  { method: "get", path: "/api/v1/reports/operating-cost" },
  { method: "get", path: "/api/v1/reports/profitability" },
  { method: "get", path: "/api/v1/reports/dashboard" },
  { method: "get", path: "/api/v1/reports/profitability/export" },
  { method: "get", path: "/api/v1/reports/operating-cost/export" },
];

/** Cocina: ver órdenes, pasar a "En cocina" y marcar pérdida: ADMIN e INVENTARIO (BR-42). */
const endpointsCocina: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/orders" },
  { method: "get", path: "/api/v1/orders/:id" },
  { method: "post", path: "/api/v1/orders/:id/send-to-kitchen" },
  { method: "post", path: "/api/v1/orders/:id/lines/:id/loss" },
];

export const EXPECTED_CASES: ExpectedCase[] = [
  ...endpointsVentasSoloAdmin.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsCocina.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: "pasa" },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsSoloAdmin.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsIngredientes.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: "pasa" },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsPlatosAmbos.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: "pasa" },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsPlatosSoloAdmin.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsRrhh.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: "pasa" },
  ]),
  ...endpointsGastosFijos.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  ...endpointsAlertas.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: "pasa" },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  // /auth/me: cualquier rol autenticado.
  { role: "ADMIN", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
  { role: "INVENTARIO", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
  { role: "RRHH", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
];
