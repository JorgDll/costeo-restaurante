import type { Role } from "./roles";

/**
 * Matriz de permisos de BR-42, declarativa y compartida: la API la usa en
 * `requirePermission` y las pruebas la recorren (IT-AUTH-02). Para un módulo
 * nuevo basta agregar su fila aquí y declarar sus endpoints en
 * `apps/api/test/permissions.int.test.ts`.
 *
 * Niveles: "E" = leer y crear/editar, "L" = solo leer, "L_STOCK" = solo leer
 * lo relativo al stock (alertas de INVENTARIO), `null` = sin acceso ("—").
 */
export type Access = "E" | "L" | "L_STOCK" | null;

export const PERMISSION_MATRIX = {
  /** Usuarios y configuración (margen mínimo, alcohol e impuesto, cargas). */
  users_settings: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Ingredientes, compras, inventario. */
  ingredients_inventory: { ADMIN: "E", INVENTARIO: "E", RRHH: null },
  /** Recetas y platos (cantidades). */
  recipes: { ADMIN: "E", INVENTARIO: "E", RRHH: null },
  /** Costo de platos (costo por plato y estado del costeo). */
  dish_cost: { ADMIN: "E", INVENTARIO: "L", RRHH: null },
  /** Precio de venta, margen y ganancia bruta de platos. */
  sale_pricing: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Empleados, salarios y horas. */
  hr: { ADMIN: "E", INVENTARIO: null, RRHH: "E" },
  /** Gastos fijos. */
  fixed_expenses: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Órdenes: tomar y cancelar (TOMADA). */
  orders: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Cocina: pasar a "En cocina" y marcar pérdida. */
  kitchen: { ADMIN: "E", INVENTARIO: "E", RRHH: null },
  /** Facturación simulada y anulación. */
  invoicing: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Dashboard, rentabilidad y exportación. */
  dashboard_reports: { ADMIN: "E", INVENTARIO: null, RRHH: null },
  /** Alertas. */
  alerts: { ADMIN: "L", INVENTARIO: "L_STOCK", RRHH: null },
} as const satisfies Record<string, Record<Role, Access>>;

export type PermissionModule = keyof typeof PERMISSION_MATRIX;
export const PERMISSION_MODULES = Object.keys(PERMISSION_MATRIX) as PermissionModule[];

/** `read` = consultar; `write` = crear/editar/cambiar estado. */
export type PermissionAction = "read" | "write";

export function accessOf(role: Role, module: PermissionModule): Access {
  return PERMISSION_MATRIX[module][role];
}

/** ¿Puede el rol hacer esa acción en el módulo? ("L_STOCK" cuenta como lectura). */
export function hasPermission(
  role: Role,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  const access = accessOf(role, module);
  if (access === null) return false;
  return action === "read" ? true : access === "E";
}

/**
 * AC-AUTH-04: el precio de venta, el margen y la ganancia bruta solo los ve
 * quien puede leer `sale_pricing`. INVENTARIO ve el costo del plato (`dish_cost`)
 * pero no estos campos. `suggestedPrice` (BR-19), `belowMinMargin` (BR-22) y
 * `minMargin` (BR-18, configuración) se derivan del margen: se ocultan con ellos.
 */
export const SALE_PRICING_FIELDS = [
  "salePrice",
  "suggestedPrice",
  "margin",
  "grossProfit",
  "belowMinMargin",
  "minMargin",
] as const;

export function canSeeSalePricing(role: Role): boolean {
  return hasPermission(role, "sale_pricing", "read");
}

/**
 * Copia del objeto sin los campos de precio y margen (`SALE_PRICING_FIELDS`) si
 * el rol no los puede ver. Con `canSeeSalePricing(role)` devuelve el original.
 */
export function redactSalePricing<T extends object>(role: Role, value: T): T {
  if (canSeeSalePricing(role)) return value;
  const copy = { ...(value as Record<string, unknown>) };
  for (const field of SALE_PRICING_FIELDS) delete copy[field];
  return copy as T;
}
