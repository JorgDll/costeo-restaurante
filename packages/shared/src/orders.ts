import { z } from "zod";

/**
 * Órdenes, cocina, facturación simulada y pérdidas (S4; docs/API.md,
 * "Órdenes", "Facturación simulada" y "Dashboard y reportes"). Los estados y
 * los contratos viven aquí para que la API (Zod) y la web compartan una sola
 * fuente. Los montos viajan como string decimal (BR-02).
 */

export const ORDER_STATUSES = ["ABIERTA", "CERRADA"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Ciclo de una línea de orden (BR-21a). */
export const ORDER_LINE_STATUSES = [
  "TOMADA",
  "EN_COCINA",
  "FACTURADA",
  "CANCELADA",
  "PERDIDA",
] as const;
export type OrderLineStatus = (typeof ORDER_LINE_STATUSES)[number];

/** Motivos de pérdida (BR-21a, BR-37). `FACTURA_ANULADA` solo lo pone la anulación. */
export const LOSS_REASONS = [
  "CLIENTE_SE_FUE",
  "CAMBIO_DE_PLATO",
  "NO_PAGO",
  "DEVOLUCION",
  "FACTURA_ANULADA",
  "OTRO",
] as const;
export type LossReason = (typeof LOSS_REASONS)[number];

/** Los motivos que se eligen a mano al marcar una línea como perdida. */
export const MANUAL_LOSS_REASONS = [
  "CLIENTE_SE_FUE",
  "CAMBIO_DE_PLATO",
  "NO_PAGO",
  "DEVOLUCION",
  "OTRO",
] as const satisfies readonly LossReason[];
export type ManualLossReason = (typeof MANUAL_LOSS_REASONS)[number];

export const INVOICE_STATUSES = ["EMITIDA", "ANULADA"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Leyenda obligatoria de la factura simulada (BR-34). */
export const INVOICE_LEGEND = "Documento simulado, sin valor fiscal";

/** Tope de porciones por línea: una mesa, no un banquete. */
export const MAX_PORTIONS = 99;
/** Tope de líneas por solicitud. */
export const MAX_ORDER_LINES = 50;

const portionsSchema = z
  .number({ error: "Debe ser un número entero de porciones." })
  .int({ error: "Debe ser un número entero de porciones." })
  .min(1, { error: "Debe ser al menos 1 porción." })
  .max(MAX_PORTIONS, { error: `Debe ser como máximo ${MAX_PORTIONS} porciones.` });

export const orderLineInputSchema = z.strictObject({
  dishId: z.uuid({ error: "Debe ser un UUID válido." }),
  portions: portionsSchema,
});
export type OrderLineInput = z.infer<typeof orderLineInputSchema>;

const linesSchema = z
  .array(orderLineInputSchema, { error: "Envía la lista de líneas." })
  .min(1, { error: "La orden necesita al menos una línea." })
  .max(MAX_ORDER_LINES, { error: `Como máximo ${MAX_ORDER_LINES} líneas por solicitud.` });

/** POST /orders: mesa o referencia y sus líneas, que nacen `TOMADA` (BR-21a, BR-36). */
export const orderCreateSchema = z.strictObject({
  tableLabel: z
    .string({ error: "Debe ser texto." })
    .trim()
    .min(1, { error: "Indica la mesa o una referencia." })
    .max(40, { error: "Debe tener como máximo 40 caracteres." }),
  lines: linesSchema,
});
export type OrderCreateInput = z.infer<typeof orderCreateSchema>;

/** POST /orders/:number/lines: agrega líneas `TOMADA` a una orden abierta. */
export const orderAddLinesSchema = z.strictObject({ lines: linesSchema });
export type OrderAddLinesInput = z.infer<typeof orderAddLinesSchema>;

/** POST /orders/:number/send-to-kitchen: las líneas indicadas o, sin `lineIds`, todas las `TOMADA`. */
export const sendToKitchenSchema = z.strictObject({
  lineIds: z
    .array(z.uuid({ error: "Debe ser un UUID válido." }), { error: "Envía una lista de líneas." })
    .min(1, { error: "Indica al menos una línea u omite el campo para enviarlas todas." })
    .max(MAX_ORDER_LINES)
    .optional(),
});
export type SendToKitchenInput = z.infer<typeof sendToKitchenSchema>;

const noteSchema = z
  .string({ error: "Debe ser texto." })
  .trim()
  .max(200, { error: "Debe tener como máximo 200 caracteres." });

/** POST /orders/:number/lines/:lineId/loss: motivo obligatorio (BR-21a); `OTRO` exige nota. */
export const lineLossSchema = z
  .strictObject({
    reason: z.enum(MANUAL_LOSS_REASONS, {
      error:
        "Indica el motivo: CLIENTE_SE_FUE, CAMBIO_DE_PLATO, NO_PAGO, DEVOLUCION u OTRO (BR-21a).",
    }),
    note: noteSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === "OTRO" && (value.note === undefined || value.note === "")) {
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: "Con el motivo OTRO describe qué pasó.",
      });
    }
  });
export type LineLossInput = z.infer<typeof lineLossSchema>;

/** POST /invoices/:number/void: motivo obligatorio (BR-37). */
export const invoiceVoidSchema = z.strictObject({
  reason: z
    .string({ error: "Indica el motivo de la anulación (BR-37)." })
    .trim()
    .min(1, { error: "Indica el motivo de la anulación (BR-37)." })
    .max(200, { error: "Debe tener como máximo 200 caracteres." }),
});
export type InvoiceVoidInput = z.infer<typeof invoiceVoidSchema>;

const isoDate = z.iso.date({ error: "Debe ser una fecha ISO 8601, p. ej. 2026-12-08." });
const pageSchema = z.coerce.number().int().min(1).default(1);
const pageSizeSchema = z.coerce.number().int().min(1).max(100).default(20);

/** Rango de días de calendario de Panamá, ambos incluidos (`from` ≤ `to`). */
function refineRange(
  value: { from?: string | undefined; to?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if (value.from !== undefined && value.to !== undefined && value.from > value.to) {
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "El fin no puede ser anterior al inicio.",
    });
  }
}

/** GET /orders. */
export const orderListQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES, { error: "Debe ser ABIERTA o CERRADA." }).optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/** GET /invoices. `from` y `to` son días de Panamá sobre la fecha de emisión. */
export const invoiceListQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    status: z.enum(INVOICE_STATUSES, { error: "Debe ser EMITIDA o ANULADA." }).optional(),
    page: pageSchema,
    pageSize: pageSizeSchema,
  })
  .superRefine(refineRange);
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;

/** GET /reports/losses: periodo obligatorio, por fecha de paso a cocina (BR-38b). */
export const lossReportQuerySchema = z
  .object({ from: isoDate, to: isoDate })
  .superRefine(refineRange);
export type LossReportQuery = z.infer<typeof lossReportQuerySchema>;

/** Línea de orden. `unitPrice` no llega a quien no ve precios de venta (BR-42). */
export interface OrderLineDto {
  id: string;
  dishId: string;
  name: string;
  portions: number;
  status: OrderLineStatus;
  /** Congelado al pasar a `EN_COCINA` (BR-35); `null` antes. 2 decimales. */
  unitPrice?: string | null;
  /** Costo por porción congelado al pasar a `EN_COCINA` (BR-35); `null` antes. 2 decimales. */
  unitCost: string | null;
  sentToKitchenAt: string | null;
  lossReason: LossReason | null;
  lossNote: string | null;
}

export interface OrderDto {
  number: number;
  tableLabel: string;
  status: OrderStatus;
  openedAt: string;
  closedAt: string | null;
  /** Número de la factura emitida (no anulada) de la orden, si la hay. */
  invoiceNumber: number | null;
  lines: OrderLineDto[];
}

/** Respuesta de POST /orders/:number/send-to-kitchen. */
export interface KitchenSendDto extends OrderDto {
  /** Alertas de stock activadas por la salida (BR-23); las llena `alertas`. */
  alertsTriggered: unknown[];
}

export interface InvoiceLineDto {
  orderLineId: string;
  dishId: string;
  name: string;
  portions: number;
  /** Precio unitario sin impuesto, congelado (BR-35). */
  unitPrice: string;
  /** Costo por porción congelado (BR-35), 2 decimales para mostrar. */
  unitCost: string;
  /** Porciones × precio unitario. */
  lineSubtotal: string;
}

export interface InvoiceDto {
  number: number;
  orderNumber: number;
  tableLabel: string;
  issuedAt: string;
  status: InvoiceStatus;
  lines: InvoiceLineDto[];
  subtotal: string;
  /** Tasa aplicada al emitir: 0 si el local no vende alcohol (BR-34). */
  taxRatePct: string;
  /** `true` si la tasa aplicada fue 0 % (comida exenta, BR-34). */
  taxExempt: boolean;
  taxAmount: string;
  total: string;
  legend: typeof INVOICE_LEGEND;
  voidReason: string | null;
  voidedAt: string | null;
}

/** Fila de GET /invoices (sin las líneas). */
export type InvoiceSummaryDto = Omit<InvoiceDto, "lines">;

export interface LossByReasonDto {
  reason: LossReason;
  portions: number;
  /** Σ porciones × costo congelado, 2 decimales (BR-38b). */
  cost: string;
}

export interface LossByDishDto {
  dishId: string;
  name: string;
  portions: number;
  cost: string;
}

/** GET /reports/losses (BR-38b): aparte del costo operativo (BR-32). */
export interface LossReportDto {
  from: string;
  to: string;
  portions: number;
  total: string;
  byReason: LossByReasonDto[];
  byDish: LossByDishDto[];
}
