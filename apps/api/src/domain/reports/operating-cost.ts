import {
  Decimal,
  type DecimalInput,
  nonNegativeDecimal,
  serializeMoney,
  serializePercentage,
} from "../costing/decimal";

/**
 * Costo operativo del mes (BR-31): ingredientes consumidos (BR-32) + personal
 * con cargas (BR-28, BR-29) + gastos fijos (BR-30). Los pesos de cada
 * componente se calculan sobre los montos **tal como se muestran** (a 2
 * decimales), de modo que el total mostrado siempre es la suma de lo mostrado.
 */

export interface OperatingCostInput {
  /** Σ porciones × costo congelado de las ventas del mes (BR-32). */
  readonly ingredients: DecimalInput;
  /** Planilla + cargas del mes (el mismo total de GET /payroll). */
  readonly payroll: DecimalInput;
  /** Total del mes de GET /fixed-expenses. */
  readonly fixedExpenses: DecimalInput;
}

export interface OperatingCostResult {
  /** Montos redondeados a centavos (half-up). */
  readonly ingredients: string;
  readonly payroll: string;
  readonly fixedExpenses: string;
  readonly total: string;
  /** Porcentaje de cada componente sobre el total, 1 decimal; todo "0.0" si el total es 0. */
  readonly breakdownPct: { ingredients: string; payroll: string; fixedExpenses: string };
}

const HUNDRED = new Decimal(100);

export function composeOperatingCost(input: OperatingCostInput): OperatingCostResult {
  const ingredients = new Decimal(
    serializeMoney(nonNegativeDecimal(input.ingredients, "ingredients", "BR-02")),
  );
  const payroll = new Decimal(
    serializeMoney(nonNegativeDecimal(input.payroll, "payroll", "BR-02")),
  );
  const fixedExpenses = new Decimal(
    serializeMoney(nonNegativeDecimal(input.fixedExpenses, "fixedExpenses", "BR-02")),
  );
  const total = ingredients.plus(payroll).plus(fixedExpenses);
  const pct = (part: Decimal) =>
    serializePercentage(total.isZero() ? new Decimal(0) : part.dividedBy(total).times(HUNDRED));
  return {
    ingredients: ingredients.toFixed(2),
    payroll: payroll.toFixed(2),
    fixedExpenses: fixedExpenses.toFixed(2),
    total: total.toFixed(2),
    breakdownPct: {
      ingredients: pct(ingredients),
      payroll: pct(payroll),
      fixedExpenses: pct(fixedExpenses),
    },
  };
}
