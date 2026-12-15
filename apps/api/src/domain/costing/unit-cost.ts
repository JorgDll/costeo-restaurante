import type { Decimal, DecimalInput } from "./decimal";
import { positiveDecimal } from "./decimal";
import type { BaseUnit, PurchaseUnit } from "./units";
import { convertToBaseUnit } from "./units";

export interface PurchaseUnitCostInput {
  readonly quantity: DecimalInput;
  readonly unit: PurchaseUnit;
  readonly totalPrice: DecimalInput;
  readonly baseUnit: BaseUnit;
}

/** BR-05: precio pagado ÷ (cantidad comprada × factor a unidad base). */
export function calculateUnitCostBase(purchase: PurchaseUnitCostInput): Decimal {
  const quantity = positiveDecimal(purchase.quantity, "quantity", "BR-05");
  const totalPrice = positiveDecimal(purchase.totalPrice, "totalPrice", "BR-05");
  const baseQuantity = convertToBaseUnit(quantity, purchase.unit, purchase.baseUnit);
  return totalPrice.dividedBy(baseQuantity);
}
