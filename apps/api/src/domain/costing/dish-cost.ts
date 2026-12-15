import { Decimal, type DecimalInput, nonNegativeDecimal, positiveDecimal } from "./decimal";
import { calculateEffectiveUnitCost, validateWastePercentage } from "./waste";

export interface RecipeLineCostInput {
  readonly ingredientId: string;
  readonly ingredientName: string;
  /** Cantidad neta en crudo y ya limpia para una porción (BR-12). */
  readonly netQuantityBase: DecimalInput;
  /** null representa ausencia de precio; nunca equivale a costo cero (BR-08). */
  readonly unitCostBase: DecimalInput | null;
  readonly wastePct: DecimalInput;
}

export type PricedRecipeLineCostInput = Omit<RecipeLineCostInput, "unitCostBase"> & {
  readonly unitCostBase: DecimalInput;
};

export interface DishCostLineResult {
  readonly ingredientId: string;
  readonly name: string;
  readonly netQuantityBase: Decimal;
  readonly unitCostBase: Decimal | null;
  readonly wastePct: Decimal;
  readonly effectiveUnitCost: Decimal | null;
  readonly lineCost: Decimal | null;
}

export interface MissingIngredient {
  readonly ingredientId: string;
  readonly name: string;
}

export type DishCostStatus = "COMPLETO" | "INCOMPLETO";

export interface DishCostResult {
  readonly costStatus: DishCostStatus;
  readonly cost: Decimal | null;
  readonly lines: readonly DishCostLineResult[];
  readonly missing: readonly MissingIngredient[];
}

interface NormalizedLine {
  readonly ingredientId: string;
  readonly name: string;
  readonly netQuantityBase: Decimal;
  readonly wastePct: Decimal;
}

interface PricedLineCalculation extends NormalizedLine {
  readonly unitCostBase: Decimal;
  readonly effectiveUnitCost: Decimal;
  readonly lineCost: Decimal;
}

function normalizeLine(line: RecipeLineCostInput): NormalizedLine {
  return {
    ingredientId: line.ingredientId,
    name: line.ingredientName,
    netQuantityBase: positiveDecimal(line.netQuantityBase, "netQuantityBase", "BR-13"),
    wastePct: validateWastePercentage(line.wastePct),
  };
}

function calculatePricedLine(line: PricedRecipeLineCostInput): PricedLineCalculation {
  const normalized = normalizeLine(line);
  const unitCostBase = nonNegativeDecimal(line.unitCostBase, "unitCostBase", "BR-13");
  const effectiveUnitCost = calculateEffectiveUnitCost(unitCostBase, normalized.wastePct);
  return {
    ...normalized,
    unitCostBase,
    effectiveUnitCost,
    // BR-13: no se redondea el costo efectivo antes de multiplicar ni la línea antes de sumar.
    lineCost: normalized.netQuantityBase.times(effectiveUnitCost),
  };
}

/** BR-13: costo de una línea ya provista de un precio vigente. */
export function calculateRecipeLineCost(line: PricedRecipeLineCostInput): Decimal {
  return calculatePricedLine(line).lineCost;
}

/** BR-08/BR-13: suma exacta o costo incompleto explícito si falta cualquier precio. */
export function calculateDishCost(lines: readonly RecipeLineCostInput[]): DishCostResult {
  const results: DishCostLineResult[] = [];
  const missing: MissingIngredient[] = [];
  let total = new Decimal("0");

  for (const line of lines) {
    if (line.unitCostBase === null) {
      const normalized = normalizeLine(line);
      results.push({
        ...normalized,
        unitCostBase: null,
        effectiveUnitCost: null,
        lineCost: null,
      });
      missing.push({ ingredientId: line.ingredientId, name: line.ingredientName });
      continue;
    }

    const calculated = calculatePricedLine({
      ...line,
      unitCostBase: line.unitCostBase,
    });
    results.push(calculated);
    total = total.plus(calculated.lineCost);
  }

  if (missing.length > 0) {
    return { costStatus: "INCOMPLETO", cost: null, lines: results, missing };
  }
  return { costStatus: "COMPLETO", cost: total, lines: results, missing };
}
