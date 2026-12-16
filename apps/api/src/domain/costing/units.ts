import {
  BASE_UNITS,
  type BaseUnit,
  PURCHASE_FAMILY,
  PURCHASE_UNITS,
  type PurchaseUnit,
} from "@costeo/shared";
import { Decimal, type DecimalInput, finiteDecimal } from "./decimal";
import { CostingError } from "./errors";

export type { BaseUnit, PurchaseUnit };
// BR-03/BR-04: las unidades viven en @costeo/shared (esquemas Zod de la API y
// formularios de la web); el dominio las reexporta para sus consumidores.
export { BASE_UNITS, PURCHASE_UNITS };

/** BR-04: factor de conversión de cada unidad de compra a la unidad base. */
const FACTOR_TO_BASE: Record<PurchaseUnit, string> = {
  KG: "1000",
  G: "1",
  L: "1000",
  ML: "1",
  U: "1",
};

/** BR-04: una compra solo puede convertirse dentro de la familia de su unidad base. */
export function assertCompatibleUnits(purchaseUnit: PurchaseUnit, baseUnit: BaseUnit): void {
  if (PURCHASE_FAMILY[purchaseUnit] !== baseUnit) {
    // La unidad bajo prueba siempre la envía el cliente: 400, no 500 (refs #6).
    throw new CostingError(
      "BR-04",
      `La unidad de compra ${purchaseUnit} no es compatible con la unidad base ${baseUnit}`,
      "input",
    );
  }
}

export function getConversionFactor(purchaseUnit: PurchaseUnit, baseUnit: BaseUnit): Decimal {
  assertCompatibleUnits(purchaseUnit, baseUnit);
  return new Decimal(FACTOR_TO_BASE[purchaseUnit]);
}

/**
 * BR-03: una receta se expresa en la unidad base de su ingrediente. La unidad
 * la envía el cliente (línea de receta): fallar aquí es un 400 citando la regla.
 */
export function assertBaseUnit(unit: BaseUnit, ingredientBaseUnit: BaseUnit): void {
  if (unit !== ingredientBaseUnit) {
    throw new CostingError(
      "BR-03",
      `La unidad de la receta debe ser ${ingredientBaseUnit}, la unidad base del ingrediente`,
      "input",
    );
  }
}

export function convertToBaseUnit(
  quantity: DecimalInput,
  purchaseUnit: PurchaseUnit,
  baseUnit: BaseUnit,
): Decimal {
  // La cantidad la envía el cliente (compra): fallar aquí es un 400 (refs #6).
  const exactQuantity = finiteDecimal(quantity, "quantity", "BR-04", "input");
  return exactQuantity.times(getConversionFactor(purchaseUnit, baseUnit));
}
