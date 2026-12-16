import { type Decimal, type DecimalInput, toDecimal } from "./decimal";
import { calculateDishCost, type DishCostResult, type RecipeLineCostInput } from "./dish-cost";
import { calculateMargin, calculateSuggestedPrice } from "./margin";

export interface DishPricingInput {
  /** Precio de venta sin impuesto (BR-16), tal como está guardado. */
  readonly salePrice: DecimalInput;
  /** Margen mínimo configurado (BR-18). */
  readonly minMarginPct: DecimalInput;
  /** Líneas de la receta con su precio vigente (`null` = sin precio, BR-08). */
  readonly lines: readonly RecipeLineCostInput[];
}

export interface DishPricingResult extends DishCostResult {
  /** Precio de venta − costo (BR-17); null si el costo está incompleto. */
  readonly grossProfit: Decimal | null;
  /** Margen sobre el precio de venta en % (BR-17); puede ser negativo. null si el costo está incompleto. */
  readonly marginPct: Decimal | null;
  /** Precio sugerido (BR-19); null si el costo está incompleto. */
  readonly suggestedPrice: Decimal | null;
  /** BR-22: el margen quedó por debajo del mínimo, comparado sin redondear. */
  readonly belowMinMargin: boolean;
}

/** BR-12: sin receta no hay costo que calcular; no es un plato a $0. */
function noRecipe(): DishCostResult {
  return { costStatus: "INCOMPLETO", cost: null, lines: [], missing: [] };
}

/**
 * Costo, margen y precio sugerido de un plato a partir de su receta y de los
 * precios vigentes de sus ingredientes (BR-13, BR-14, BR-17, BR-19).
 *
 * Un plato sin receta queda `INCOMPLETO` con `cost: null`, igual que cuando
 * falta un precio (BR-08), y por eso tampoco tiene margen ni precio sugerido.
 */
export function calculateDishPricing(input: DishPricingInput): DishPricingResult {
  const costResult = input.lines.length === 0 ? noRecipe() : calculateDishCost(input.lines);
  if (costResult.cost === null) {
    return {
      ...costResult,
      grossProfit: null,
      marginPct: null,
      suggestedPrice: null,
      belowMinMargin: false,
    };
  }

  const margin = calculateMargin(input.salePrice, costResult.cost);
  return {
    ...costResult,
    grossProfit: margin.grossProfit,
    marginPct: margin.marginPct,
    suggestedPrice: calculateSuggestedPrice(costResult.cost, input.minMarginPct),
    belowMinMargin: margin.marginPct.lessThan(toDecimal(input.minMarginPct)),
  };
}
