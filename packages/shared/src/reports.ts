import { z } from "zod";
import type { AlertType } from "./alerts";
import { monthSchema } from "./hr";
import type { LossByDishDto, LossByReasonDto } from "./orders";

/**
 * Contratos de los reportes (S4): costo operativo del mes (BR-31, BR-32),
 * rentabilidad por plato (BR-38, BR-39), dashboard y exportación (BR-40).
 * Los decimales viajan como texto: montos con 2 decimales y porcentajes con 1
 * (BR-02). Ver docs/API.md.
 */

const isoDate = z.iso.date({ error: "Debe ser una fecha ISO 8601, p. ej. 2026-12-08." });

export const EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

const exportFormatSchema = z.enum(EXPORT_FORMATS, { error: "Debe ser xlsx o pdf." });

/** `month` por defecto: el mes en curso (día de Panamá). */
export const reportMonthQuerySchema = z.object({ month: monthSchema.optional() });
export type ReportMonthQuery = z.infer<typeof reportMonthQuerySchema>;

export const operatingCostExportQuerySchema = z.object({
  month: monthSchema.optional(),
  format: exportFormatSchema,
});
export type OperatingCostExportQuery = z.infer<typeof operatingCostExportQuerySchema>;

function refineRange(value: { from: string; to: string }, ctx: z.RefinementCtx) {
  if (value.from > value.to) {
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: "El fin no puede ser anterior al inicio.",
    });
  }
}

/** Periodo obligatorio, días de Panamá con ambos extremos incluidos. `limit`: cuántos platos por extremo. */
export const profitabilityQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    limit: z.coerce.number().int().min(1).max(50).default(5),
  })
  .superRefine(refineRange);
export type ProfitabilityQuery = z.infer<typeof profitabilityQuerySchema>;

export const profitabilityExportQuerySchema = z
  .object({ from: isoDate, to: isoDate, format: exportFormatSchema })
  .superRefine(refineRange);
export type ProfitabilityExportQuery = z.infer<typeof profitabilityExportQuerySchema>;

/** Una fila de rentabilidad por plato (BR-38). */
export interface ProfitabilityDishDto {
  dishId: string;
  name: string;
  portions: number;
  /** Ingreso sin impuesto, 2 decimales. */
  revenue: string;
  /** Costo congelado al venderse, 2 decimales. */
  cost: string;
  /** Ingreso − costo (BR-38), 2 decimales. */
  profit: string;
  /** Ganancia / ingreso, 1 decimal; `null` si el ingreso es 0. */
  marginPct: string | null;
}

export interface ProfitabilityDto {
  from: string;
  to: string;
  limit: number;
  /** Facturas emitidas (no anuladas) con ventas en el periodo. */
  invoices: number;
  portions: number;
  revenue: string;
  cost: string;
  profit: string;
  marginPct: string | null;
  /** Todos los platos vendidos, de mayor a menor ganancia total (BR-39). */
  dishes: ProfitabilityDishDto[];
  /** Los `limit` primeros de `dishes`. */
  mostProfitable: ProfitabilityDishDto[];
  /** Los `limit` últimos de `dishes`, del menos rentable hacia arriba. */
  leastProfitable: ProfitabilityDishDto[];
}

export interface OperatingCostDto {
  month: string;
  /** Σ porciones × costo congelado de las ventas del mes (BR-32). */
  ingredients: string;
  payroll: {
    base: string;
    burden: {
      cssPct: string;
      eduInsurancePct: string;
      occupationalRiskPct: string;
      totalPct: string;
      amount: string;
    };
    /** Planilla + cargas; coincide con `total` de GET /payroll. */
    total: string;
  };
  /** Coincide con `monthTotal` de GET /fixed-expenses?month=. */
  fixedExpenses: string;
  /** Suma de los tres componentes tal como se muestran. */
  total: string;
  breakdownPct: { ingredients: string; payroll: string; fixedExpenses: string };
  info: {
    /** Compras del mes: dato informativo, no es costo (BR-32). */
    purchasesInMonth: string;
    salesWithoutTax: string;
    /** Pérdidas del mes (BR-38b): aparte del costo operativo. */
    losses: string;
  };
}

export interface DashboardSalesDayDto {
  day: string;
  revenue: string;
  cost: string;
  profit: string;
}

export interface DashboardAlertDto {
  id: string;
  type: AlertType;
  targetName: string;
  message: string;
  dishId: string | null;
  ingredientId: string | null;
}

export interface DashboardDto {
  month: string;
  operatingCost: OperatingCostDto;
  sales: {
    invoices: number;
    portions: number;
    revenue: string;
    cost: string;
    /** Ganancia bruta: ventas sin impuesto − costo congelado (BR-38). */
    profit: string;
    marginPct: string | null;
    /** Ventas sin impuesto − costo operativo total del mes. */
    operatingResult: string;
  };
  losses: {
    portions: number;
    total: string;
    byReason: LossByReasonDto[];
    byDish: LossByDishDto[];
  };
  mostProfitable: ProfitabilityDishDto[];
  leastProfitable: ProfitabilityDishDto[];
  alerts: { active: number; items: DashboardAlertDto[] };
  series: {
    /** Un punto por día del mes (los días sin ventas valen 0). */
    salesByDay: DashboardSalesDayDto[];
  };
}
