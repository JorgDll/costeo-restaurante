import type { Decimal, DecimalInput } from "./decimal";
import { positiveDecimal } from "./decimal";
import { CostingError } from "./errors";
import { getYieldFactor } from "./waste";

export interface RecipeConsumptionInput {
  readonly netQuantityBase: DecimalInput;
  readonly wastePct: DecimalInput;
  /** Entero positivo; los servicios convierten el int de Prisma a string. */
  readonly portions: DecimalInput;
}

/**
 * BR-21: cantidad bruta a descontar por línea al pasar a EN_COCINA.
 * La función solo calcula; la transición, el stock y la transacción pertenecen al servicio.
 */
export function calculateGrossConsumption(line: RecipeConsumptionInput): Decimal {
  const netQuantity = positiveDecimal(line.netQuantityBase, "netQuantityBase", "BR-21");
  const portions = positiveDecimal(line.portions, "portions", "BR-21");
  if (!portions.isInteger()) {
    throw new CostingError("BR-21", "portions debe ser un entero mayor que cero");
  }
  return netQuantity.dividedBy(getYieldFactor(line.wastePct)).times(portions);
}
