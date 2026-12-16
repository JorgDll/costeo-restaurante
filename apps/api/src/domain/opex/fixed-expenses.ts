import { Decimal, type DecimalInput, toDecimal } from "../costing/decimal";
import { monthEnd, monthStart } from "./calendar";

/**
 * Gastos fijos del mes (BR-30). Un gasto mensual aporta su monto cada mes de
 * vigencia; uno anual se prorratea en 12 meses (monto ÷ 12). La vigencia va de
 * la fecha de inicio a la de fin (opcional) y se mide por meses completos:
 * un mes cuenta entero si la vigencia toca alguno de sus días.
 */

export type Periodicity = "MENSUAL" | "ANUAL";

export interface FixedExpenseInput {
  id: string;
  amount: DecimalInput;
  periodicity: Periodicity;
  /** "AAAA-MM-DD". */
  startsOn: string;
  endsOn: string | null;
  /** Desactivado y sin fecha de fin: no cuenta en ningún mes. */
  active: boolean;
}

export interface FixedExpenseLine {
  id: string;
  inForce: boolean;
  /** Lo que aporta al mes; 0 si está fuera de vigencia. */
  amount: Decimal;
}

export interface FixedExpensesResult {
  month: string;
  lines: FixedExpenseLine[];
  total: Decimal;
}

/** ¿Está vigente el gasto en el mes? (BR-30) */
export function isInForce(expense: FixedExpenseInput, month: string): boolean {
  if (!expense.active && expense.endsOn === null) return false;
  if (expense.startsOn > monthEnd(month)) return false;
  return expense.endsOn === null || expense.endsOn >= monthStart(month);
}

/** Aporte del gasto al mes: mensual = monto, anual = monto ÷ 12, fuera de vigencia = 0. */
export function monthlyAmount(expense: FixedExpenseInput, month: string): Decimal {
  if (!isInForce(expense, month)) return new Decimal(0);
  const amount = toDecimal(expense.amount);
  return expense.periodicity === "ANUAL" ? amount.dividedBy(12) : amount;
}

/** Gastos fijos del mes con su total (BR-30). */
export function calculateFixedExpenses(
  month: string,
  expenses: readonly FixedExpenseInput[],
): FixedExpensesResult {
  const lines = expenses.map((expense) => ({
    id: expense.id,
    inForce: isInForce(expense, month),
    amount: monthlyAmount(expense, month),
  }));
  return {
    month,
    lines,
    total: lines.reduce((sum, line) => sum.plus(line.amount), new Decimal(0)),
  };
}
