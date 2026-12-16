import type { PermissionAction, PermissionModule } from "@costeo/shared";

/**
 * Registro de endpoints protegidos para la prueba parametrizada de la matriz
 * BR-42 (IT-AUTH-02). CÓMO AGREGAR UN MÓDULO NUEVO: añade aquí una fila por
 * endpoint (método, ruta, módulo de PERMISSION_MATRIX y acción) y quita el
 * módulo de PENDING_MODULES; la prueba recorre los 3 roles y exige 403 donde
 * la matriz niega el acceso.
 */
export interface ProtectedEndpoint {
  method: "get" | "post" | "put" | "patch";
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
];

/** Módulos de la matriz cuyos endpoints todavía no existen (los traen las tareas S1 a S4). */
export const PENDING_MODULES: PermissionModule[] = [
  "ingredients_inventory",
  "recipes",
  "dish_cost",
  "sale_pricing",
  "hr",
  "fixed_expenses",
  "orders",
  "kitchen",
  "invoicing",
  "dashboard_reports",
  "alerts",
];
