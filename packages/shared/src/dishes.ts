import { z } from "zod";
import {
  type BaseUnit,
  baseUnitSchema,
  moneyStringSchema,
  nombreSchema,
  quantityStringSchema,
} from "./ingredients";
import type { WasteOrigin } from "./waste-reference";

/**
 * Platos y recetas (docs/API.md, "Platos y recetas"). El costo, el margen y
 * el precio sugerido **no se piden ni se guardan**: la API los deriva de la
 * receta con los precios vigentes en cada consulta (BR-14).
 */

/**
 * ¿El string decimal (ya sin signo) es mayor que 0? Se mira el texto y nunca
 * se convierte a `number` (BR-02): un valor positivo tiene algún dígito distinto de 0.
 */
export function isPositiveDecimalString(value: string): boolean {
  return /[1-9]/.test(value);
}

/** Precio de venta sin impuesto, mayor que 0 (BR-16). */
export const salePriceSchema = moneyStringSchema.refine(isPositiveDecimalString, {
  error: "Debe ser mayor que 0 (BR-16).",
});

/** Crear un plato (docs/API.md, `POST /dishes`). */
export const dishCreateSchema = z.strictObject({
  name: nombreSchema,
  category: nombreSchema,
  salePrice: salePriceSchema,
});
export type DishCreateInput = z.infer<typeof dishCreateSchema>;

/**
 * Editar un plato: nombre, categoría, precio (BR-16) o estado. No se borra:
 * se desactiva (BR-45). Activarlo exige que tenga receta (BR-12): lo comprueba
 * el servicio contra los datos.
 */
export const dishUpdateSchema = z
  .strictObject({
    name: nombreSchema,
    category: nombreSchema,
    salePrice: salePriceSchema,
    active: z.boolean({ error: "Debe ser verdadero o falso." }),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo para actualizar.",
  });
export type DishUpdateInput = z.infer<typeof dishUpdateSchema>;

/** Una línea de receta: ingrediente y cantidad neta por porción (BR-12). */
export const recipeLineInputSchema = z.strictObject({
  ingredientId: z.uuid({ error: "Debe ser un UUID válido." }),
  /** Cantidad neta en crudo y ya limpia para una porción, en la unidad `unit` (BR-12). */
  quantity: quantityStringSchema,
  /** Debe ser la unidad base del ingrediente (BR-03); lo comprueba el servicio. */
  unit: baseUnitSchema,
});
export type RecipeLineInput = z.infer<typeof recipeLineInputSchema>;

/**
 * Reemplazar la receta completa (`PUT /dishes/:id/recipe`). Sin ingredientes
 * repetidos (una receta los combina en una sola línea) y con cantidades
 * mayores que 0 (BR-12). Que los ingredientes existan, estén activos (BR-45)
 * y midan en la unidad indicada (BR-03) lo comprueba el servicio.
 */
export const recipeReplaceSchema = z
  .strictObject({ lines: z.array(recipeLineInputSchema) })
  .superRefine(({ lines }, ctx) => {
    if (lines.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "La receta necesita al menos un ingrediente.",
        path: ["lines"],
      });
      return;
    }
    const firstLineOf = new Map<string, number>();
    lines.forEach((line, index) => {
      if (!isPositiveDecimalString(line.quantity)) {
        ctx.addIssue({
          code: "custom",
          message: "Debe ser mayor que 0 (BR-12).",
          path: ["lines", index, "quantity"],
        });
      }
      const firstLine = firstLineOf.get(line.ingredientId);
      if (firstLine === undefined) {
        firstLineOf.set(line.ingredientId, index);
        return;
      }
      ctx.addIssue({
        code: "custom",
        message: `El ingrediente ya está en la línea ${firstLine + 1}: una receta no lo repite.`,
        path: ["lines", index, "ingredientId"],
      });
    });
  });
export type RecipeReplaceInput = z.infer<typeof recipeReplaceSchema>;

/** Órdenes admitidos por `GET /dishes`: por nombre, o por margen (derivado, BR-17). */
export const DISH_SORTS = ["name:asc", "name:desc", "margin:asc", "margin:desc"] as const;
export type DishSort = (typeof DISH_SORTS)[number];

/**
 * Filtros de `GET /dishes`. `active` llega como texto de la consulta y el
 * servicio lo interpreta. Los parámetros que no están aquí se ignoran.
 */
export const dishListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  /** Búsqueda por nombre (contiene, sin distinguir mayúsculas); vacío = todos. */
  q: z
    .string({ error: "Debe ser texto." })
    .trim()
    .max(120, { error: "Debe tener como máximo 120 caracteres." })
    .optional()
    .transform((value) => (value === undefined || value === "" ? undefined : value)),
  active: z.enum(["true", "false"], { error: "Debe ser true o false." }).optional(),
  sort: z
    .enum(DISH_SORTS, { error: "Debe ser name:asc, name:desc, margin:asc o margin:desc." })
    .default("name:asc"),
});
export type DishListQuery = z.infer<typeof dishListQuerySchema>;

/** `COMPLETO`: todos los ingredientes tienen precio (BR-08). `INCOMPLETO`: falta alguno o no hay receta (BR-12). */
export type DishCostStatus = "COMPLETO" | "INCOMPLETO";

/** Ingrediente de la receta que todavía no tiene precio registrado (BR-08). */
export interface DishMissingDto {
  ingredientId: string;
  name: string;
}

/** Línea de la receta con su desglose de costo (O1). Los decimales viajan como string (BR-02). */
export interface DishLineDto {
  ingredientId: string;
  name: string;
  /** Cantidad neta por porción en la unidad base, con 3 decimales (BR-12). */
  netQuantity: string;
  baseUnit: BaseUnit;
  /** Costo vigente por unidad base (BR-06) con 4 decimales; null si el ingrediente no tiene precio (BR-08). */
  unitCost: string | null;
  /** Merma del ingrediente (BR-09), con 2 decimales. */
  wastePct: string;
  wasteOrigin: WasteOrigin;
  /** Costo efectivo por unidad base (BR-10) con 4 decimales; null si falta el precio. */
  effectiveUnitCost: string | null;
  /** Cantidad neta × costo efectivo, sin redondeos intermedios (BR-13), con 2 decimales; null si falta el precio. */
  lineCost: string | null;
}

/**
 * Plato tal como lo devuelve la API. El costo se calcula en cada consulta
 * (BR-14). Los campos de precio y margen (`SALE_PRICING_FIELDS`) solo van en la
 * respuesta de quien puede leer `sale_pricing`: INVENTARIO recibe el plato sin
 * ellos (BR-42, AC-AUTH-04).
 */
export interface DishDto {
  id: string;
  name: string;
  category: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  costStatus: DishCostStatus;
  /** Suma de las líneas (BR-13), con 2 decimales. null si el costo está incompleto (BR-08) o no hay receta (BR-12). */
  cost: string | null;
  /** Ingredientes sin precio registrado (BR-08); vacío si el costo está completo. */
  missing: DishMissingDto[];
  /** Precio de venta sin impuesto (BR-16), con 2 decimales. */
  salePrice: string;
  /** Precio de venta − costo (BR-17), con 2 decimales; null si el costo está incompleto. */
  grossProfit: string | null;
  /** Ganancia bruta ÷ precio de venta × 100 (BR-17), con 1 decimal; admite negativos. null si el costo está incompleto. */
  margin: string | null;
  /** Costo ÷ (1 − margen mínimo/100) (BR-19), con 2 decimales; null si el costo está incompleto. */
  suggestedPrice: string | null;
  /** Margen mínimo configurado (BR-18), con 1 decimal. */
  minMargin: string;
  /** Margen por debajo del mínimo (BR-22), comparado sin redondear. */
  belowMinMargin: boolean;
}

/** Detalle del plato (`GET /dishes/:id`): el plato con el desglose de su receta (O1). */
export interface DishDetailDto extends DishDto {
  /** Ordenadas por nombre del ingrediente; vacía si el plato aún no tiene receta. */
  lines: DishLineDto[];
}

/**
 * Plato activo que usa un ingrediente cuyo precio o merma acaba de cambiar
 * (BR-15). Su costo ya aparece recalculado con los precios vigentes (BR-14).
 */
export interface AffectedDishDto {
  id: string;
  name: string;
  costStatus: DishCostStatus;
  cost: string | null;
}
