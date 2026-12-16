import type { Decimal, DecimalInput } from "./decimal";
import { nonNegativeDecimal } from "./decimal";

export interface PurchasePrice {
  readonly unitCostBase: DecimalInput;
  readonly purchasedAt: Date;
  /** createdAt de la compra: desempata a favor del último registro (DATABASE.md). */
  readonly createdAt: Date;
}

function isMoreRecent(candidate: PurchasePrice, current: PurchasePrice): boolean {
  const candidatePurchaseTime = candidate.purchasedAt.getTime();
  const currentPurchaseTime = current.purchasedAt.getTime();

  if (candidatePurchaseTime !== currentPurchaseTime) {
    return candidatePurchaseTime > currentPurchaseTime;
  }
  return candidate.createdAt.getTime() > current.createdAt.getTime();
}

/** No muta el historial: BR-07 exige conservar todas las compras. */
export function findCurrentPurchase<T extends PurchasePrice>(purchases: readonly T[]): T | null {
  let current: T | null = null;
  for (const purchase of purchases) {
    if (current === null || isMoreRecent(purchase, current)) {
      current = purchase;
    }
  }
  return current;
}

/** BR-06: último precio por fecha de compra y luego por fecha de registro; nunca promedio. */
export function getCurrentUnitCost(purchases: readonly PurchasePrice[]): Decimal | null {
  const current = findCurrentPurchase(purchases);
  if (current === null) {
    return null;
  }
  return nonNegativeDecimal(current.unitCostBase, "unitCostBase", "BR-06");
}
