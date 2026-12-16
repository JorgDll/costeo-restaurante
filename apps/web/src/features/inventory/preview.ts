import type { PurchaseUnit } from "@costeo/shared";
import { Decimal, normalizeDecimalInput } from "../../lib/decimal";

const FACTOR: Record<PurchaseUnit, number> = { KG: 1000, G: 1, L: 1000, ML: 1, U: 1 };
const UNSIGNED = /^\d+(\.\d+)?$/;

/**
 * Cantidad escrita por la persona → unidad base, con decimal exacto (BR-02,
 * BR-04). `null` si no es un decimal sin signo mayor que 0.
 */
export function toBaseQuantity(raw: string, unit: PurchaseUnit): string | null {
  const value = normalizeDecimalInput(raw);
  if (!UNSIGNED.test(value)) return null;
  const quantity = new Decimal(value);
  return quantity.gt(0) ? quantity.mul(FACTOR[unit]).toString() : null;
}

/**
 * Vista previa del stock tras el movimiento (BR-21b): `stock` ± la cantidad
 * convertida. `direction` -1 resta (merma o ajuste que falta) y 1 suma.
 * Solo estima mientras se escribe; el valor oficial lo devuelve la API.
 */
export function previewStockAfter(
  stock: string,
  raw: string,
  unit: PurchaseUnit,
  direction: 1 | -1,
): string | null {
  const base = toBaseQuantity(raw, unit);
  if (base === null) return null;
  const delta = new Decimal(base).mul(direction);
  return new Decimal(stock).plus(delta).toString();
}
