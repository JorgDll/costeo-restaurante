import type { PermissionAction, PermissionModule } from "@costeo/shared";

/**
 * Registro de endpoints protegidos para la prueba parametrizada de la matriz
 * BR-42 (IT-AUTH-02). CÓMO AGREGAR UN MÓDULO NUEVO: añade aquí una fila por
 * endpoint (método, ruta, módulo de PERMISSION_MATRIX y acción) y quita el
 * módulo de PENDING_MODULES; la prueba recorre los 3 roles y exige 403 donde
 * la matriz niega el acceso.
 */
export interface ProtectedEndpoint {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** Ruta con el prefijo /api/v1. `:id` se sustituye por un UUID inexistente. */
  path: string;
  module: PermissionModule;
  action: PermissionAction;
}

export const PROTECTED_ENDPOINTS: ProtectedEndpoint[] = [
  { method: "get", path: "/api/v1/users", module: "users_settings", action: "read" },
  { method: "post", path: "/api/v1/users", module: "users_settings", action: "write" },
  { method: "patch", path: "/api/v1/users/:id", module: "users_settings", action: "write" },
  { method: "get", path: "/api/v1/settings", module: "users_settings", action: "read" },
  { method: "put", path: "/api/v1/settings", module: "users_settings", action: "write" },
  { method: "get", path: "/api/v1/ingredients", module: "ingredients_inventory", action: "read" },
  { method: "post", path: "/api/v1/ingredients", module: "ingredients_inventory", action: "write" },
  {
    method: "get",
    path: "/api/v1/ingredients/:id",
    module: "ingredients_inventory",
    action: "read",
  },
  {
    method: "patch",
    path: "/api/v1/ingredients/:id",
    module: "ingredients_inventory",
    action: "write",
  },
  {
    method: "delete",
    path: "/api/v1/ingredients/:id",
    module: "ingredients_inventory",
    action: "write",
  },
  {
    method: "get",
    path: "/api/v1/ingredients/:id/purchases",
    module: "ingredients_inventory",
    action: "read",
  },
  {
    method: "post",
    path: "/api/v1/ingredients/:id/purchases",
    module: "ingredients_inventory",
    action: "write",
  },
  {
    method: "get",
    path: "/api/v1/waste-references",
    module: "ingredients_inventory",
    action: "read",
  },
  { method: "get", path: "/api/v1/inventory", module: "ingredients_inventory", action: "read" },
  {
    method: "get",
    path: "/api/v1/inventory/:id/movements",
    module: "ingredients_inventory",
    action: "read",
  },
  {
    method: "post",
    path: "/api/v1/inventory/movements",
    module: "ingredients_inventory",
    action: "write",
  },
  { method: "get", path: "/api/v1/dishes", module: "dish_cost", action: "read" },
  { method: "post", path: "/api/v1/dishes", module: "sale_pricing", action: "write" },
  { method: "get", path: "/api/v1/dishes/:id", module: "dish_cost", action: "read" },
  { method: "patch", path: "/api/v1/dishes/:id", module: "sale_pricing", action: "write" },
  { method: "put", path: "/api/v1/dishes/:id/recipe", module: "recipes", action: "write" },
  // RRHH (S3): empleados, jornadas y planilla (módulo `hr`).
  { method: "get", path: "/api/v1/employees", module: "hr", action: "read" },
  { method: "post", path: "/api/v1/employees", module: "hr", action: "write" },
  { method: "get", path: "/api/v1/employees/:id", module: "hr", action: "read" },
  { method: "patch", path: "/api/v1/employees/:id", module: "hr", action: "write" },
  { method: "get", path: "/api/v1/employees/:id/work-logs", module: "hr", action: "read" },
  { method: "post", path: "/api/v1/employees/:id/work-logs", module: "hr", action: "write" },
  { method: "delete", path: "/api/v1/work-logs/:id", module: "hr", action: "write" },
  { method: "get", path: "/api/v1/payroll", module: "hr", action: "read" },
  // Gastos fijos (S3): solo ADMIN (módulo `fixed_expenses`).
  { method: "get", path: "/api/v1/fixed-expenses", module: "fixed_expenses", action: "read" },
  { method: "post", path: "/api/v1/fixed-expenses", module: "fixed_expenses", action: "write" },
  {
    method: "patch",
    path: "/api/v1/fixed-expenses/:id",
    module: "fixed_expenses",
    action: "write",
  },
  // Alertas (S2): ADMIN e INVENTARIO leen (este solo las de stock); RRHH no (BR-42).
  { method: "get", path: "/api/v1/alerts", module: "alerts", action: "read" },
  { method: "get", path: "/api/v1/alerts/count", module: "alerts", action: "read" },
];

/** Módulos de la matriz cuyos endpoints todavía no existen (los traen las tareas S1 a S4). */
export const PENDING_MODULES: PermissionModule[] = [
  "orders",
  "kitchen",
  "invoicing",
  "dashboard_reports",
];
