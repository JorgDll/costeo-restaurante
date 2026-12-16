import { Decimal, type DecimalInput, nonNegativeDecimal } from "./decimal";
import { CostingError } from "./errors";

const ONE_HUNDRED = new Decimal("100");
const ONE = new Decimal("1");

/** BR-09: la merma en crudo debe cumplir 0 ≤ merma < 100. */
export function validateWastePercentage(wastePct: DecimalInput): Decimal {
  const percentage = nonNegativeDecimal(wastePct, "wastePct", "BR-09");
  if (percentage.greaterThanOrEqualTo(ONE_HUNDRED)) {
    throw new CostingError("BR-09", "wastePct debe ser menor que 100");
  }
  return percentage;
}

export function getYieldFactor(wastePct: DecimalInput): Decimal {
  return ONE.minus(validateWastePercentage(wastePct).dividedBy(ONE_HUNDRED));
}

/** BR-10: costo por unidad base ÷ rendimiento; no incluye pérdida por cocción. */
export function calculateEffectiveUnitCost(
  unitCostBase: DecimalInput,
  wastePct: DecimalInput,
): Decimal {
  const unitCost = nonNegativeDecimal(unitCostBase, "unitCostBase", "BR-10");
  return unitCost.dividedBy(getYieldFactor(wastePct));
}
