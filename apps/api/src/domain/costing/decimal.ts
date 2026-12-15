import Decimal from "decimal.js";
import { CostingError, type CostingRule } from "./errors";

export { Decimal };

/** Los servicios convierten Prisma.Decimal con toString() antes de entrar al dominio. */
export type DecimalInput = string | Decimal;

export function toDecimal(value: DecimalInput): Decimal {
  return value instanceof Decimal ? value : new Decimal(value);
}

export function finiteDecimal(value: DecimalInput, field: string, rule: CostingRule): Decimal {
  let result: Decimal;
  try {
    result = toDecimal(value);
  } catch {
    throw new CostingError(rule, `${field} debe ser un decimal válido`);
  }

  if (!result.isFinite()) {
    throw new CostingError(rule, `${field} debe ser un decimal finito`);
  }
  return result;
}

export function positiveDecimal(value: DecimalInput, field: string, rule: CostingRule): Decimal {
  const result = finiteDecimal(value, field, rule);
  if (!result.greaterThan(0)) {
    throw new CostingError(rule, `${field} debe ser mayor que cero`);
  }
  return result;
}

export function nonNegativeDecimal(value: DecimalInput, field: string, rule: CostingRule): Decimal {
  const result = finiteDecimal(value, field, rule);
  if (result.isNegative()) {
    throw new CostingError(rule, `${field} no puede ser negativo`);
  }
  return result;
}

/** BR-02: el redondeo half-up ocurre únicamente al serializar para presentación. */
export function serializeMoney(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(2, Decimal.ROUND_HALF_UP);
}

export function serializeBaseUnitCost(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(4, Decimal.ROUND_HALF_UP);
}

export function serializePercentage(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(1, Decimal.ROUND_HALF_UP);
}
