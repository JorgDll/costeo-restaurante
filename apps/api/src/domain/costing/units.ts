import { Decimal, type DecimalInput, finiteDecimal } from "./decimal";
import { CostingError } from "./errors";

export const BASE_UNITS = ["G", "ML", "U"] as const;
export type BaseUnit = (typeof BASE_UNITS)[number];

export const PURCHASE_UNITS = ["KG", "G", "L", "ML", "U"] as const;
export type PurchaseUnit = (typeof PURCHASE_UNITS)[number];

interface UnitDefinition {
  readonly baseUnit: BaseUnit;
  readonly factorToBase: string;
}

const UNIT_DEFINITIONS = {
  KG: { baseUnit: "G", factorToBase: "1000" },
  G: { baseUnit: "G", factorToBase: "1" },
  L: { baseUnit: "ML", factorToBase: "1000" },
  ML: { baseUnit: "ML", factorToBase: "1" },
  U: { baseUnit: "U", factorToBase: "1" },
} as const satisfies Record<PurchaseUnit, UnitDefinition>;

/** BR-04: una compra solo puede convertirse dentro de la familia de su unidad base. */
export function assertCompatibleUnits(purchaseUnit: PurchaseUnit, baseUnit: BaseUnit): void {
  if (UNIT_DEFINITIONS[purchaseUnit].baseUnit !== baseUnit) {
    throw new CostingError(
      "BR-04",
      `La unidad de compra ${purchaseUnit} no es compatible con la unidad base ${baseUnit}`,
    );
  }
}

export function getConversionFactor(purchaseUnit: PurchaseUnit, baseUnit: BaseUnit): Decimal {
  assertCompatibleUnits(purchaseUnit, baseUnit);
  return new Decimal(UNIT_DEFINITIONS[purchaseUnit].factorToBase);
}

export function convertToBaseUnit(
  quantity: DecimalInput,
  purchaseUnit: PurchaseUnit,
  baseUnit: BaseUnit,
): Decimal {
  const exactQuantity = finiteDecimal(quantity, "quantity", "BR-04");
  return exactQuantity.times(getConversionFactor(purchaseUnit, baseUnit));
}
