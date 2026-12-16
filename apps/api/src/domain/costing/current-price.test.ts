import { describe, expect, it } from "vitest";
import { findCurrentPurchase, getCurrentUnitCost } from "./current-price";

const purchases = [
  {
    id: "compra-media",
    unitCostBase: "0.0100",
    purchasedAt: new Date("2026-12-10T00:00:00.000Z"),
    createdAt: new Date("2026-12-10T08:00:00.000Z"),
  },
  {
    id: "compra-antigua",
    unitCostBase: "0.0080",
    purchasedAt: new Date("2026-12-01T00:00:00.000Z"),
    createdAt: new Date("2026-12-01T08:00:00.000Z"),
  },
  {
    id: "compra-vigente",
    unitCostBase: "0.0095",
    purchasedAt: new Date("2026-12-12T00:00:00.000Z"),
    createdAt: new Date("2026-12-12T08:00:00.000Z"),
  },
] as const;

describe("UT-COST-03 precio vigente", () => {
  it("BR-06 elige la compra más reciente aunque el historial esté desordenado", () => {
    expect(findCurrentPurchase(purchases)?.id).toBe("compra-vigente");
    expect(getCurrentUnitCost(purchases)?.toString()).toBe("0.0095");
    expect(purchases.map((purchase) => purchase.id)).toEqual([
      "compra-media",
      "compra-antigua",
      "compra-vigente",
    ]);
  });

  it("BR-06 desempata la misma fecha de compra por el último registro", () => {
    const purchasedAt = new Date("2026-12-12T00:00:00.000Z");
    const tiedPurchases = [
      {
        id: "registrada-primero",
        unitCostBase: "0.011",
        purchasedAt,
        createdAt: new Date("2026-12-12T08:00:00.000Z"),
      },
      {
        id: "registrada-despues",
        unitCostBase: "0.012",
        purchasedAt,
        createdAt: new Date("2026-12-12T09:00:00.000Z"),
      },
    ] as const;

    expect(findCurrentPurchase(tiedPurchases)?.id).toBe("registrada-despues");
    expect(getCurrentUnitCost(tiedPurchases)?.toString()).toBe("0.012");
  });

  it("BR-08 devuelve null cuando el ingrediente no tiene ningún precio", () => {
    expect(findCurrentPurchase([])).toBeNull();
    expect(getCurrentUnitCost([])).toBeNull();
  });
});
