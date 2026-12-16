import { describe, expect, it } from "vitest";
import { summarizeLosses } from "./losses";
import { panamaDayRange } from "./period";

describe("UT-ORD-02: pérdidas del periodo (BR-38b)", () => {
  it("BR-38b suma porciones × costo congelado por motivo y por plato", () => {
    const summary = summarizeLosses([
      {
        dishId: "a",
        dishName: "Ropa vieja",
        reason: "CLIENTE_SE_FUE",
        portions: 2,
        unitCost: "2.710889",
      },
      {
        dishId: "b",
        dishName: "Sancocho",
        reason: "FACTURA_ANULADA",
        portions: 1,
        unitCost: "1.85",
      },
      {
        dishId: "a",
        dishName: "Ropa vieja",
        reason: "FACTURA_ANULADA",
        portions: 1,
        unitCost: "2.5",
      },
    ]);
    expect(summary.portions).toBe(4);
    // 5.421778 + 1.85 + 2.5 = 9.771778
    expect(summary.total.toFixed(6)).toBe("9.771778");
    expect(
      summary.byReason.map((group) => [group.key, group.portions, group.cost.toFixed(2)]),
    ).toEqual([
      ["CLIENTE_SE_FUE", 2, "5.42"],
      ["FACTURA_ANULADA", 2, "4.35"],
    ]);
    expect(
      summary.byDish.map((group) => [group.key.name, group.portions, group.cost.toFixed(2)]),
    ).toEqual([
      ["Ropa vieja", 3, "7.92"],
      ["Sancocho", 1, "1.85"],
    ]);
  });

  it("BR-38b sin pérdidas todo es cero y los empates se ordenan por nombre", () => {
    expect(summarizeLosses([]).total.toFixed(2)).toBe("0.00");
    const tie = summarizeLosses([
      { dishId: "z", dishName: "Yuca", reason: "NO_PAGO", portions: 1, unitCost: "1" },
      { dishId: "y", dishName: "Arroz", reason: "DEVOLUCION", portions: 1, unitCost: "1" },
    ]);
    expect(tie.byDish.map((group) => group.key.name)).toEqual(["Arroz", "Yuca"]);
    expect(tie.byReason.map((group) => group.key)).toEqual(["DEVOLUCION", "NO_PAGO"]);
  });
});

describe("periodo en días de Panamá", () => {
  it("cubre de la medianoche de Panamá del primer día a la del día siguiente al último", () => {
    const { start, end } = panamaDayRange("2026-12-01", "2026-12-31");
    expect(start.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-01T05:00:00.000Z");
  });

  it("rechaza fechas inválidas y un rango invertido", () => {
    expect(() => panamaDayRange("2026-02-30", "2026-03-01")).toThrow(RangeError);
    expect(() => panamaDayRange("dic", "2026-03-01")).toThrow(RangeError);
    expect(() => panamaDayRange("2026-03-02", "2026-03-01")).toThrow(RangeError);
  });
});
