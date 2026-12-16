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
  // Cantidad y precio los envía el cliente: fallar aquí es un 400 (refs #6).
  const quantity = positiveDecimal(purchase.quantity, "quantity", "BR-05", "input");
  const totalPrice = positiveDecimal(purchase.totalPrice, "totalPrice", "BR-05", "input");
  const baseQuantity = convertToBaseUnit(quantity, purchase.unit, purchase.baseUnit);
  return totalPrice.dividedBy(baseQuantity);
}
