import { z } from "zod";
import type { WasteOrigin } from "./waste-reference";
import { wastePctSchema } from "./waste-reference";

/**
 * Unidades de medida del sistema métrico (BR-03, BR-04). Viven aquí para que
 * la API (Zod) y los formularios de la web compartan una sola fuente; el
 * dominio (`apps/api/src/domain/costing/units.ts`) las reexporta.
 */
export const BASE_UNITS = ["G", "ML", "U"] as const;
export type BaseUnit = (typeof BASE_UNITS)[number];

export const PURCHASE_UNITS = ["KG", "G", "L", "ML", "U"] as const;
export type PurchaseUnit = (typeof PURCHASE_UNITS)[number];

/** BR-04: familia (unidad base) a la que pertenece cada unidad de compra. */
export const PURCHASE_FAMILY: Record<PurchaseUnit, BaseUnit> = {
  KG: "G",
  G: "G",
  L: "ML",
  ML: "ML",
  U: "U",
};

/** ¿La unidad de compra pertenece a la familia de la unidad base (BR-04)? */
export function isSameUnitFamily(purchaseUnit: PurchaseUnit, baseUnit: BaseUnit): boolean {
  return PURCHASE_FAMILY[purchaseUnit] === baseUnit;
}

const NOT_DECIMAL = 'Envía el valor como texto decimal exacto, p. ej. "1.250" (BR-02).';

/**
 * Cantidad en string decimal con hasta 3 decimales, sin signo (BR-02; columna
 * `numeric(12,3)`). Que sea mayor que 0 lo exige el motor de costos con su
 * regla citada (BR-05), no la forma del valor.
 */
export const quantityStringSchema = z
  .string({ error: NOT_DECIMAL })
  .regex(/^\d{1,9}(\.\d{1,3})?$/, {
    error: "Debe ser un decimal con hasta 3 decimales y sin signo.",
  });

/** Dinero en string decimal con hasta 2 decimales, sin signo (BR-02). */
export const moneyStringSchema = z.string({ error: NOT_DECIMAL }).regex(/^\d{1,10}(\.\d{1,2})?$/, {
  error: "Debe ser un decimal con hasta 2 decimales y sin signo.",
});

export const nombreSchema = z
  .string({ error: "Debe ser texto." })
  .trim()
  .min(1, { error: "No puede estar vacío." })
  .max(120, { error: "Debe tener como máximo 120 caracteres." });

export const baseUnitSchema = z.enum(BASE_UNITS, { error: "Debe ser G, ML o U (BR-03)." });
const purchaseUnitSchema = z.enum(PURCHASE_UNITS, { error: "Debe ser KG, G, L, ML o U (BR-04)." });

/**
 * Crear un ingrediente (docs/API.md, "Ingredientes y compras"). La merma se
 * resuelve con `resolveWaste` (BR-11): la referencia prellena el valor y un %
 * explícito prevalece como PERSONALIZADA.
 */
export const ingredientCreateSchema = z
  .strictObject({
    name: nombreSchema,
    category: nombreSchema,
    baseUnit: baseUnitSchema,
    /** Debe ser de la misma familia que `baseUnit` (BR-04). */
    defaultPurchaseUnit: purchaseUnitSchema,
    /** Stock mínimo en unidad base; 0 por defecto. */
    minStock: quantityStringSchema.default("0"),
    /** Clave del catálogo GET /waste-references (BR-11). */
    wasteReferenceKey: z
      .string({ error: "Debe ser texto." })
      .trim()
      .min(1, { error: "No puede estar vacío." })
      .max(60, { error: "Debe tener como máximo 60 caracteres." })
      .optional(),
    /** % explícito: prevalece sobre la referencia y queda PERSONALIZADA (BR-11). */
    wastePct: wastePctSchema.optional(),
  })
  .refine((value) => isSameUnitFamily(value.defaultPurchaseUnit, value.baseUnit), {
    error: "La unidad de compra no pertenece a la familia de la unidad base (BR-04).",
    path: ["defaultPurchaseUnit"],
  });
export type IngredientCreateInput = z.infer<typeof ingredientCreateSchema>;

/**
 * Editar o desactivar un ingrediente. La unidad base no se edita: invalidaría
 * el stock y las compras ya registradas. La familia de `defaultPurchaseUnit`
 * (BR-04) se comprueba en el servicio contra la unidad base almacenada.
 * La merma solo se recalcula si se envía `wastePct` o `wasteReferenceKey`.
 */
export const ingredientUpdateSchema = z
  .strictObject({
    name: nombreSchema,
    category: nombreSchema,
    defaultPurchaseUnit: purchaseUnitSchema,
    minStock: quantityStringSchema,
    active: z.boolean({ error: "Debe ser verdadero o falso." }),
    wasteReferenceKey: z
      .string({ error: "Debe ser texto." })
      .trim()
      .min(1, { error: "No puede estar vacío." })
      .max(60, { error: "Debe tener como máximo 60 caracteres." })
      .optional(),
    wastePct: wastePctSchema.optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo para actualizar.",
  });
export type IngredientUpdateInput = z.infer<typeof ingredientUpdateSchema>;

/**
 * Registrar una compra (BR-05). Que `quantity` y `totalPrice` sean mayores que
 * 0 lo exige el motor (`calculateUnitCostBase`, BR-05) con su regla citada; la
 * familia de `unit` (BR-04) también, contra la unidad base del ingrediente.
 */
export const purchaseCreateSchema = z.strictObject({
  purchasedAt: z.iso.date({ error: "Debe ser una fecha ISO 8601, p. ej. 2026-12-08." }),
  quantity: quantityStringSchema,
  unit: purchaseUnitSchema,
  totalPrice: moneyStringSchema,
  supplier: z
    .string({ error: "Debe ser texto." })
    .trim()
    .min(1, { error: "No puede estar vacío." })
    .max(120, { error: "Debe tener como máximo 120 caracteres." })
    .optional(),
});
export type PurchaseCreateInput = z.infer<typeof purchaseCreateSchema>;

/** Ingrediente tal como lo devuelve la API. Los decimales viajan como string (BR-02). */
export interface IngredientDto {
  id: string;
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: PurchaseUnit;
  /** Merma 0 ≤ x < 100 (BR-09), serializada con 2 decimales. */
  wastePct: string;
  /** Origen del valor de la merma (BR-11, BR-11b). */
  wasteOrigin: WasteOrigin;
  wasteReferenceKey: string | null;
  /** Stock mínimo en unidad base, serializado con 3 decimales. */
  minStock: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Costo por unidad base de la última compra (BR-06); null si nunca se ha comprado (BR-08). */
  currentUnitCost: string | null;
  /** `currentUnitCost` ÷ (1 − merma/100) (BR-10); null si falta el precio. */
  effectiveUnitCost: string | null;
  /** Σ movimientos en unidad base (BR-20), serializado con 3 decimales. */
  stock: string;
  /** Sin ningún precio registrado (BR-08). */
  missingPrice: boolean;
  /** Stock igual o por debajo del mínimo (BR-23). */
  belowMinStock: boolean;
}

/** Compra del historial (BR-07): inmutable una vez registrada. */
export interface PurchaseDto {
  id: string;
  ingredientId: string;
  /** Fecha de compra, "2026-12-08". */
  purchasedAt: string;
  quantity: string;
  unit: PurchaseUnit;
  totalPrice: string;
  /** Derivado al registrar: `totalPrice` ÷ (`quantity` × factor) (BR-05). */
  unitCostBase: string;
  supplier: string | null;
  createdAt: string;
}

/** Respuesta paginada estándar (docs/API.md, "Convenciones"). */
export interface Paginated<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}
