import { Decimal, type DecimalInput, nonNegativeDecimal, positiveDecimal } from "./decimal";
import { CostingError } from "./errors";

export const DEFAULT_MIN_MARGIN_PCT = "30";
const ONE_HUNDRED = new Decimal("100");
const ONE = new Decimal("1");

export interface MarginResult {
  readonly grossProfit: Decimal;
  readonly marginPct: Decimal;
}

/** BR-17: margen sobre el precio de venta sin impuesto, no markup sobre el costo. */
export function calculateMargin(salePrice: DecimalInput, dishCost: DecimalInput): MarginResult {
  const price = positiveDecimal(salePrice, "salePrice", "BR-16");
  const cost = nonNegativeDecimal(dishCost, "dishCost", "BR-17");
  const grossProfit = price.minus(cost);
  return {
    grossProfit,
    marginPct: grossProfit.dividedBy(price).times(ONE_HUNDRED),
  };
}

/** BR-19: precio de ayuda para conservar el margen mínimo; no modifica el precio de venta. */
export function calculateSuggestedPrice(
  dishCost: DecimalInput,
  minMarginPct: DecimalInput = DEFAULT_MIN_MARGIN_PCT,
): Decimal {
  const cost = nonNegativeDecimal(dishCost, "dishCost", "BR-19");
  const margin = nonNegativeDecimal(minMarginPct, "minMarginPct", "BR-19");
  // La fórmula BR-19 solo tiene un precio finito y no negativo para márgenes menores que 100 %.
  if (margin.greaterThanOrEqualTo(ONE_HUNDRED)) {
    throw new CostingError("BR-19", "minMarginPct debe ser menor que 100");
  }
  return cost.dividedBy(ONE.minus(margin.dividedBy(ONE_HUNDRED)));
}
