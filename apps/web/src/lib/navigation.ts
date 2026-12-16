import type { Role } from "@costeo/shared";
import { hasPermission, type PermissionModule } from "@costeo/shared";
import {
  Bell,
  ChefHat,
  DollarSign,
  LayoutDashboard,
  type LucideIcon,
  Package,
  Settings,
  ShoppingCart,
  Users,
  UtensilsCrossed,
} from "lucide-react";

/**
 * Definición de la navegación. Cada ítem está asociado a un módulo
 * de PERMISSION_MATRIX (BR-42). La función `filterNavByRole` devuelve
 * solo los que el rol puede leer.
 */

interface NavItem {
  /** Ruta relativa (p. ej. "/dashboard") */
  path: string;
  /** Etiqueta visible */
  label: string;
  /** Módulo de permisos (BR-42) */
  module: PermissionModule | null;
  /** Icono Lucide */
  icon: LucideIcon;
  /** Si es true, se muestra siempre (p. ej. para ADMIN) */
  always?: boolean;
}

/** Navegación principal del sistema. */
export const NAV_ITEMS: NavItem[] = [
  {
    path: "/dashboard",
    label: "Dashboard",
    module: "dashboard_reports",
    icon: LayoutDashboard,
  },
  {
    path: "/ingredients",
    label: "Ingredientes",
    module: "ingredients_inventory",
    icon: Package,
  },
  {
    path: "/dishes",
    label: "Platos",
    module: "recipes",
    icon: ChefHat,
  },
  {
    path: "/orders",
    label: "Órdenes",
    module: "orders",
    icon: ShoppingCart,
  },
  {
    path: "/kitchen",
    label: "Cocina",
    module: "kitchen",
    icon: UtensilsCrossed,
  },
  {
    path: "/alerts",
    label: "Alertas",
    module: "alerts",
    icon: Bell,
  },
  {
    path: "/employees",
    label: "Empleados",
    module: "hr",
    icon: Users,
  },
  {
    path: "/expenses",
    label: "Gastos fijos",
    module: "fixed_expenses",
    icon: DollarSign,
  },
  {
    path: "/settings",
    label: "Configuración",
    module: "users_settings",
    icon: Settings,
  },
];

/**
 * Filtra la navegación según el rol del usuario.
 * Usa PERMISSION_MATRIX de @costeo/shared (BR-42).
 * No duplica la matriz: la importa y consulta.
 */
export function filterNavByRole(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    // Si no tiene módulo, se muestra (reservado para futuro)
    if (!item.module) return true;
    // El rol debe tener al menos lectura en el módulo
    return hasPermission(role, item.module, "read");
  });
}

/**
 * Primera ruta legible para el rol. Se usa como destino por defecto
 * después del login y en la ruta índice.
 * ADMIN → /dashboard, INVENTARIO → /ingredients, RRHH → /employees.
 */
export function defaultRouteForRole(role: Role): string {
  const items = filterNavByRole(role);
  return items[0]?.path ?? "/login";
}

/** Etiqueta legible del rol. */
export function roleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    ADMIN: "Administrador",
    INVENTARIO: "Inventario",
    RRHH: "Recursos Humanos",
  };
  return labels[role];
}
