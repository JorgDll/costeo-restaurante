import { describe, expect, it } from "vitest";
import {
  ingredientsConsumed,
  panamaDay,
  rankDishes,
  type SoldLine,
  salesByDay,
  summarizeProfitability,
} from "./sales";

const line = (overrides: Partial<SoldLine> = {}): SoldLine => ({
  invoiceNumber: 1,
  day: "2026-12-10",
  dishId: "a",
  dishName: "Ropa vieja",
  portions: 2,
  lineSubtotal: "15.00",
  lineCost: "5.421778",
  ...overrides,
});

describe("UT-REP-01: rentabilidad por plato (BR-38, BR-39)", () => {
  it("BR-38 ingreso, costo congelado, ganancia = ingreso − costo y margen %", () => {
    const summary = summarizeProfitability([
      line(),
      line({ invoiceNumber: 2, portions: 1, lineSubtotal: "7.50", lineCost: "2.710889" }),
    ]);
    expect(summary.invoices).toBe(2);
    expect(summary.portions).toBe(3);
    expect(summary.revenue.toFixed(2)).toBe("22.50");
    expect(summary.cost.toFixed(6)).toBe("8.132667");
    expect(summary.profit.toFixed(6)).toBe("14.367333");
    expect(summary.marginPct?.toFixed(1)).toBe("63.9");
    expect(summary.dishes).toHaveLength(1);
  });

  it("BR-39 ordena por ganancia total, no por margen, y desempata por nombre", () => {
    const summary = summarizeProfitability([
      // Margen altísimo pero poca ganancia total.
      line({ dishId: "c", dishName: "Té", portions: 1, lineSubtotal: "1.00", lineCost: "0.01" }),
      line({ dishId: "a", dishName: "Ropa vieja", lineSubtotal: "30.00", lineCost: "10.00" }),
      line({ dishId: "b", dishName: "Arroz", lineSubtotal: "30.00", lineCost: "10.00" }),
    ]);
    expect(summary.dishes.map((dish) => dish.name)).toEqual(["Arroz", "Ropa vieja", "Té"]);
  });

  it("BR-02 suma decimales exactos (0.1 + 0.2 = 0.3)", () => {
    const summary = summarizeProfitability([
      line({ lineSubtotal: "0.1", lineCost: "0" }),
      line({ invoiceNumber: 2, lineSubtotal: "0.2", lineCost: "0" }),
    ]);
    expect(summary.revenue.toString()).toBe("0.3");
  });

  it("sin ventas devuelve ceros y margen nulo", () => {
    const summary = summarizeProfitability([]);
    expect(summary.invoices).toBe(0);
    expect(summary.revenue.isZero()).toBe(true);
    expect(summary.marginPct).toBeNull();
    expect(summary.dishes).toEqual([]);
  });

  it("un plato con ganancia negativa queda al final y su margen es negativo", () => {
    const summary = summarizeProfitability([
      line({ dishId: "x", dishName: "Promo", lineSubtotal: "5.00", lineCost: "6.00" }),
      line(),
    ]);
    expect(summary.dishes.at(-1)?.name).toBe("Promo");
    expect(summary.dishes.at(-1)?.marginPct?.toFixed(1)).toBe("-20.0");
  });

  it("rechaza montos negativos o inválidos", () => {
    expect(() => summarizeProfitability([line({ lineCost: "-1" })])).toThrow();
    expect(() => summarizeProfitability([line({ lineSubtotal: "abc" })])).toThrow();
  });

  it("BR-39 más rentables = primeros; menos rentables = últimos, del peor hacia arriba", () => {
    const dishes = summarizeProfitability(
      ["a", "b", "c", "d"].map((id, index) =>
        line({ dishId: id, dishName: id, lineSubtotal: String(40 - index * 10), lineCost: "0" }),
      ),
    ).dishes;
    const { mostProfitable, leastProfitable } = rankDishes(dishes, 2);
    expect(mostProfitable.map((dish) => dish.name)).toEqual(["a", "b"]);
    expect(leastProfitable.map((dish) => dish.name)).toEqual(["d", "c"]);
    expect(rankDishes(dishes, 0)).toEqual({ mostProfitable: [], leastProfitable: [] });
    expect(rankDishes(dishes, 10).mostProfitable).toHaveLength(4);
    // Con pocos platos no se repiten en los dos extremos.
    const few = rankDishes(dishes, 3);
    expect(few.mostProfitable.map((dish) => dish.name)).toEqual(["a", "b", "c"]);
    expect(few.leastProfitable.map((dish) => dish.name)).toEqual(["d"]);
  });
});

describe("UT-REP-02: ingredientes consumidos y serie diaria (BR-32)", () => {
  it("BR-32 ingredientes consumidos = Σ porciones × costo congelado", () => {
    expect(ingredientsConsumed([line(), line({ lineCost: "0.12" })]).toFixed(6)).toBe("5.541778");
    expect(ingredientsConsumed([]).isZero()).toBe(true);
  });

  it("agrupa por día, rellena los días sin ventas y calcula la ganancia", () => {
    const days = ["2026-12-09", "2026-12-10", "2026-12-11"];
    const series = salesByDay(
      [line(), line({ lineSubtotal: "5.00", lineCost: "1.00" }), line({ day: "2026-12-30" })],
      days,
    );
    expect(
      series.map((point) => [point.day, point.revenue.toFixed(2), point.profit.toFixed(2)]),
    ).toEqual([
      ["2026-12-09", "0.00", "0.00"],
      ["2026-12-10", "20.00", "13.58"],
      ["2026-12-11", "0.00", "0.00"],
    ]);
  });

  it("el día de Panamá es UTC−5: las 23:30 de Panamá del 31 siguen siendo diciembre", () => {
    expect(panamaDay(new Date("2027-01-01T04:30:00.000Z"))).toBe("2026-12-31");
    expect(panamaDay(new Date("2026-12-10T05:00:00.000Z"))).toBe("2026-12-10");
    expect(panamaDay(new Date("2026-12-10T04:59:59.999Z"))).toBe("2026-12-09");
  });
});
