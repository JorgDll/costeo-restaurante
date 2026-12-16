import BaseDecimal from "decimal.js";
import { CostingError, type CostingErrorOrigin, type CostingRule } from "./errors";

const D = BaseDecimal.clone({ precision: 40, rounding: BaseDecimal.ROUND_HALF_UP });

export { D as Decimal };
export type Decimal = BaseDecimal;

/** Los servicios convierten Prisma.Decimal con toString() antes de entrar al dominio. */
export type DecimalInput = string | Decimal;

export function toDecimal(value: DecimalInput): Decimal {
  return value instanceof D ? value : new D(value.toString());
}

/**
 * Valida un decimal exacto. `origin` indica de dónde viene el dato: `input`
 * (cliente → 400) o `stored` (BD → 500); por defecto `stored`, que es lo
 * conservador: no se culpa al cliente sin haberlo marcado (refs #6).
 */
export function finiteDecimal(
  value: DecimalInput,
  field: string,
  rule: CostingRule,
  origin: CostingErrorOrigin = "stored",
): Decimal {
  let result: Decimal;
  try {
    result = toDecimal(value);
  } catch {
    throw new CostingError(rule, `${field} debe ser un decimal válido`, origin);
  }

  if (!result.isFinite()) {
    throw new CostingError(rule, `${field} debe ser un decimal finito`, origin);
  }
  return result;
}

export function positiveDecimal(
  value: DecimalInput,
  field: string,
  rule: CostingRule,
  origin: CostingErrorOrigin = "stored",
): Decimal {
  const result = finiteDecimal(value, field, rule, origin);
  if (!result.greaterThan(0)) {
    throw new CostingError(rule, `${field} debe ser mayor que cero`, origin);
  }
  return result;
}

export function nonNegativeDecimal(
  value: DecimalInput,
  field: string,
  rule: CostingRule,
  origin: CostingErrorOrigin = "stored",
): Decimal {
  const result = finiteDecimal(value, field, rule, origin);
  if (result.isNegative()) {
    throw new CostingError(rule, `${field} no puede ser negativo`, origin);
  }
  return result;
}

/** BR-02: el redondeo half-up ocurre únicamente al serializar para presentación. */
export function serializeMoney(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(2, D.ROUND_HALF_UP);
}

export function serializeBaseUnitCost(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(4, D.ROUND_HALF_UP);
}

export function serializePercentage(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(1, D.ROUND_HALF_UP);
}

/**
 * Cantidad en unidad base al serializar: 3 decimales, como la columna
 * `numeric(12,3)` de las cantidades (DATABASE.md §1).
 */
export function serializeQuantity(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(3, D.ROUND_HALF_UP);
}

/**
 * Porcentaje guardado (`numeric(5,2)`, p. ej. la merma o las cargas): se
 * muestra con sus 2 decimales. No es un porcentaje derivado: esos usan
 * `serializePercentage` (BR-02).
 */
export function serializeStoredPercentage(value: DecimalInput): string {
  return finiteDecimal(value, "value", "BR-02").toFixed(2, D.ROUND_HALF_UP);
}
