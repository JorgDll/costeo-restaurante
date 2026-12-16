import { z } from "zod";
import { accessOf } from "./permissions";
import type { Role } from "./roles";

/**
 * Alertas (S2): margen bajo (BR-22) y stock bajo (BR-23). Los tipos y los
 * contratos de la API viven aquí para que la API (Zod) y la web compartan una
 * sola fuente.
 */
export const ALERT_TYPES = ["MARGEN_BAJO", "STOCK_BAJO"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_STATUSES = ["ACTIVA", "RESUELTA"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

/**
 * BR-42: ADMIN ve todas las alertas; INVENTARIO, solo las de stock (el margen
 * es información de precio de venta que no puede leer); RRHH, ninguna.
 */
export function visibleAlertTypes(role: Role): readonly AlertType[] {
  const access = accessOf(role, "alerts");
  if (access === "L" || access === "E") return ALERT_TYPES;
  if (access === "L_STOCK") return ["STOCK_BAJO"];
  return [];
}

const pageSchema = z.coerce.number().int().min(1).default(1);
const pageSizeSchema = z.coerce.number().int().min(1).max(100).default(20);

/** GET /alerts */
export const alertListQuerySchema = z.object({
  status: z.enum(ALERT_STATUSES, { error: "Debe ser ACTIVA o RESUELTA." }).optional(),
  type: z.enum(ALERT_TYPES, { error: "Debe ser MARGEN_BAJO o STOCK_BAJO." }).optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});
export type AlertListQuery = z.infer<typeof alertListQuerySchema>;

export interface AlertDto {
  id: string;
  type: AlertType;
  status: AlertStatus;
  /** Plato de una alerta de margen (enlace a `/platos/:id`). */
  dishId: string | null;
  /** Ingrediente de una alerta de stock (enlace a `/ingredientes/:id`). */
  ingredientId: string | null;
  /** Nombre del plato o del ingrediente. */
  targetName: string;
  message: string;
  /** Margen (%, 1 decimal) o stock en unidad base (3 decimales) al momento de la alerta. */
  observedValue: string;
  /** Margen mínimo (%) o stock mínimo con el que se comparó. */
  threshold: string;
  triggeredAt: string;
  resolvedAt: string | null;
  /**
   * ¿Ya salió el correo de la activación? (BR-25). Solo lo recibe ADMIN: es un
   * dato de la configuración del correo del administrador. `false` también
   * significa "pendiente" o "no se envió" (SMTP sin configurar, caído o alerta
   * creada por la semilla).
   */
  emailSent?: boolean;
}

/** Alerta que una operación activó; la informan las respuestas de compras y movimientos. */
export interface AlertTriggeredDto {
  id: string;
  type: AlertType;
  status: AlertStatus;
  dishId?: string;
  ingredientId?: string;
  /** El correo sale en segundo plano: al responder siempre es `false` (pendiente). */
  emailSent: boolean;
}

/** GET /alerts/count */
export interface AlertCountDto {
  active: number;
}

/**
 * Deja solo las alertas informadas que el rol puede ver (BR-42): una compra
 * registrada por INVENTARIO no debe revelarle que un plato bajó de margen.
 */
export function filterAlertsForRole<T>(role: Role, alerts: readonly T[]): T[] {
  const visible: readonly string[] = visibleAlertTypes(role);
  return alerts.filter((alert) => {
    const type = (alert as { type?: unknown } | null)?.type;
    return typeof type === "string" && visible.includes(type);
  });
}
