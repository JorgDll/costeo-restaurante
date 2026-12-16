import { z } from "zod";
import { type BaseUnit, PURCHASE_UNITS } from "./ingredients";

/**
 * Inventario (S2): el stock se mueve solo con movimientos (BR-20). Los tipos
 * y los contratos de la API viven aquí para que la API (Zod) y la web
 * compartan una sola fuente.
 */
export const MOVEMENT_TYPES = ["ENTRADA", "SALIDA_PREPARACION", "SALIDA_MERMA", "AJUSTE"] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Los únicos tipos que se registran a mano (las entradas y las salidas por preparación son automáticas). */
export const MANUAL_MOVEMENT_TYPES = ["SALIDA_MERMA", "AJUSTE"] as const;
export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];

/** Estado del stock frente al mínimo (BR-23). */
export const STOCK_STATUSES = ["OK", "BAJO", "SIN_STOCK"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/**
 * Cantidad con signo opcional y hasta 3 decimales (BR-02; columna
 * `numeric(12,3)`). El signo solo tiene sentido en `AJUSTE`; la regla por
 * tipo la revisa `movementCreateSchema`.
 */
const signedQuantitySchema = z
  .string({ error: 'Envía el valor como texto decimal exacto, p. ej. "-350" (BR-02).' })
  .regex(/^-?\d{1,9}(\.\d{1,3})?$/, {
    error: "Debe ser un decimal con hasta 3 decimales, con signo opcional.",
  });

const reasonSchema = z
  .string({ error: "Debe ser texto." })
  .trim()
  .max(200, { error: "Debe tener como máximo 200 caracteres." });

/** ¿El texto decimal vale 0 (p. ej. "0", "-0.000")? Se mira el texto, sin convertir a float. */
function isZeroDecimalString(value: string): boolean {
  return /^-?0+(\.0+)?$/.test(value);
}

/**
 * POST /inventory/movements (BR-20, BR-21b):
 *
 * - `SALIDA_MERMA`: `quantity` es lo perdido, positivo; se guarda negativo.
 * - `AJUSTE`: `quantity` con signo (conteo físico: + sobra, − falta) y
 *   `reason` obligatorio (AC-S2-02).
 *
 * `unit` es opcional: si falta se usa la unidad base del ingrediente; si se
 * envía debe ser de su familia (BR-04) y se convierte con el motor.
 */
export const movementCreateSchema = z
  .strictObject({
    ingredientId: z.uuid({ error: "Debe ser un UUID válido." }),
    type: z.enum(MANUAL_MOVEMENT_TYPES, { error: "Debe ser SALIDA_MERMA o AJUSTE." }),
    quantity: signedQuantitySchema,
    unit: z.enum(PURCHASE_UNITS, { error: "Debe ser KG, G, L, ML o U (BR-04)." }).optional(),
    reason: reasonSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (isZeroDecimalString(value.quantity)) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "No puede ser cero." });
    } else if (value.type === "SALIDA_MERMA" && value.quantity.startsWith("-")) {
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "En una merma indica la cantidad perdida en positivo.",
      });
    }
    if (value.type === "AJUSTE" && (value.reason === undefined || value.reason === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Un ajuste exige el motivo (BR-20).",
      });
    }
  });
export type MovementCreateInput = z.infer<typeof movementCreateSchema>;

/** Filtros de GET /inventory. */
export const inventoryListQuerySchema = z.object({
  status: z.enum(STOCK_STATUSES, { error: "Debe ser OK, BAJO o SIN_STOCK." }).optional(),
  q: z.string().trim().max(120).optional(),
  /** Por defecto solo los ingredientes activos. */
  includeInactive: z
    .enum(["true", "false"], { error: 'Debe ser "true" o "false".' })
    .default("false")
    .transform((value) => value === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type InventoryListQuery = z.infer<typeof inventoryListQuerySchema>;

/** Fila de GET /inventory. Los decimales viajan como string (BR-02). */
export interface InventoryItemDto {
  ingredientId: string;
  name: string;
  category: string;
  baseUnit: BaseUnit;
  active: boolean;
  /** Σ movimientos en unidad base (BR-20), 3 decimales. */
  stock: string;
  /** Stock mínimo en unidad base, 3 decimales (BR-23). */
  minStock: string;
  /** `SIN_STOCK` si el stock es 0; `BAJO` si es ≤ mínimo (BR-23); si no, `OK`. */
  status: StockStatus;
}

export interface InventorySummary {
  ok: number;
  low: number;
  empty: number;
}

export interface InventoryListDto {
  data: InventoryItemDto[];
  page: number;
  pageSize: number;
  /** Filas que cumplen todos los filtros. */
  total: number;
  /** Conteo por estado con los filtros `q` y `includeInactive` (sin `status`), para los filtros de la pantalla. */
  summary: InventorySummary;
}

/** Línea del kardex (GET /inventory/:ingredientId/movements). */
export interface MovementDto {
  id: string;
  ingredientId: string;
  type: MovementType;
  /** Con signo, en unidad base, 3 decimales. */
  quantityBase: string;
  /** Saldo del ingrediente justo después de este movimiento, 3 decimales. */
  balanceAfter: string;
  reason: string;
  purchaseId: string | null;
  orderLineId: string | null;
  createdById: string;
  occurredAt: string;
}

/** Respuesta de POST /inventory/movements. */
export interface MovementRegistration {
  movement: MovementDto;
  /** Estado del ingrediente ya con el movimiento aplicado. */
  item: InventoryItemDto;
  /** Alertas activadas o resueltas; las llena la tarea `alertas` (BR-23). */
  /**
   * Punto de extensión: hoy siempre vacía. La tarea `alertas` la llenará con
   * las alertas de stock activadas o resueltas por este movimiento (BR-23).
   */
  alertsTriggered: unknown[];
}
