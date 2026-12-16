import { z } from "zod";
import { isPositiveDecimalString } from "./dishes";
import { monthSchema } from "./hr";
import { moneyStringSchema, nombreSchema } from "./ingredients";

/**
 * Gastos fijos (docs/API.md, "Gastos fijos (S3)"). Categoría, monto,
 * periodicidad mensual o anual y vigencia con fecha de inicio y fin opcional
 * (BR-30). Un gasto anual se prorratea en 12 meses.
 */

export const EXPENSE_CATEGORIES = [
  "ALQUILER",
  "ELECTRICIDAD",
  "GAS",
  "AGUA",
  "INTERNET",
  "OTROS",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PERIODICITIES = ["MENSUAL", "ANUAL"] as const;
export type Periodicity = (typeof PERIODICITIES)[number];

const isoDate = z.iso.date({ error: "Debe ser una fecha ISO 8601, p. ej. 2026-12-08." });
const categorySchema = z.enum(EXPENSE_CATEGORIES, {
  error: "Debe ser ALQUILER, ELECTRICIDAD, GAS, AGUA, INTERNET u OTROS (BR-30).",
});
const periodicitySchema = z.enum(PERIODICITIES, { error: "Debe ser MENSUAL o ANUAL (BR-30)." });
const amountSchema = moneyStringSchema.refine(isPositiveDecimalString, {
  error: "Debe ser mayor que 0.",
});

const END_BEFORE_START = "El fin no puede ser anterior al inicio.";

export const fixedExpenseCreateSchema = z
  .strictObject({
    category: categorySchema,
    description: nombreSchema,
    amount: amountSchema,
    periodicity: periodicitySchema,
    startsOn: isoDate,
    endsOn: isoDate.optional(),
  })
  .refine((value) => value.endsOn === undefined || value.endsOn >= value.startsOn, {
    error: END_BEFORE_START,
    path: ["endsOn"],
  });
export type FixedExpenseCreateInput = z.infer<typeof fixedExpenseCreateSchema>;

/** Editar o desactivar. Desactivar sin fecha de fin la fija en hoy; reactivar la borra. */
export const fixedExpenseUpdateSchema = z
  .strictObject({
    category: categorySchema,
    description: nombreSchema,
    amount: amountSchema,
    periodicity: periodicitySchema,
    startsOn: isoDate,
    endsOn: isoDate.nullable(),
    active: z.boolean({ error: "Debe ser verdadero o falso." }),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo para actualizar.",
  })
  .refine((value) => !value.startsOn || !value.endsOn || value.endsOn >= value.startsOn, {
    error: END_BEFORE_START,
    path: ["endsOn"],
  });
export type FixedExpenseUpdateInput = z.infer<typeof fixedExpenseUpdateSchema>;

/** `month` es el mes del que se calcula el aporte y el total (por defecto, el mes actual). */
export const fixedExpenseListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  month: monthSchema.optional(),
  active: z
    .enum(["true", "false"], { error: "Debe ser true o false." })
    .transform((value) => value === "true")
    .optional(),
});
export type FixedExpenseListQuery = z.infer<typeof fixedExpenseListQuerySchema>;

export interface FixedExpenseDto {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  periodicity: Periodicity;
  startsOn: string;
  endsOn: string | null;
  active: boolean;
  /** Lo que aporta al mes consultado: mensual = monto, anual = monto/12, fuera de vigencia = 0 (BR-30). */
  monthAmount: string;
  inForce: boolean;
}

export interface FixedExpenseListDto {
  data: FixedExpenseDto[];
  page: number;
  pageSize: number;
  total: number;
  month: string;
  /** Total de gastos fijos del mes sobre todos los gastos, no solo la página. */
  monthTotal: string;
}
