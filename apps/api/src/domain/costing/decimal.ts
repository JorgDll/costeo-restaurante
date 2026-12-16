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

/**
 * Costo por unidad base tal como se persiste: la columna es `numeric(14,6)`
 * (DATABASE.md §1), así que se redondea a 6 decimales half-up **antes** de
 * guardar (BR-02) y el repositorio de pruebas guarda exactamente lo mismo que
 * PostgreSQL, sin depender del redondeo silencioso de la BD (refs #6).
 * Si el redondeo deja el costo en 0.000000 (p. ej. $0.01 por toneladas), se
 * rechaza con BR-05: el ingrediente quedaría con costo 0 y pasaría por
 * "costo completo" sin serlo (BR-08).
 */
export function serializeStoredUnitCost(unitCostBase: DecimalInput): string {
  // El costo deriva de la compra que envía el cliente: su rechazo es un 400.
  const stored = finiteDecimal(unitCostBase, "unitCostBase", "BR-05", "input").toFixed(
    6,
    D.ROUND_HALF_UP,
  );
  if (toDecimal(stored).isZero()) {
    throw new CostingError(
      "BR-05",
      "unitCostBase redondeado a 6 decimales debe ser mayor que 0",
      "input",
    );
  }
  return stored;
}
