import { describe, expect, it } from "vitest";
import { type Decimal, serializeMoney, serializePercentage } from "./decimal";
import { calculateDishPricing } from "./dish-pricing";

const carne = {
  ingredientId: "carne-res",
  ingredientName: "Carne de res",
  netQuantityBase: "250",
  unitCostBase: "0.0095",
  wastePct: "10",
} as const;

/** Serializa un monto que debe existir: si es null, la prueba falla aquí. */
function money(value: Decimal | null): string {
  if (value === null) throw new Error("Se esperaba un monto y llegó null.");
  return serializeMoney(value);
}

function percentage(value: Decimal | null): string {
  if (value === null) throw new Error("Se esperaba un porcentaje y llegó null.");
  return serializePercentage(value);
}

describe("UT-COST-10 costo, margen y precio sugerido del plato", () => {
  it("BR-13/BR-17/BR-19 resuelve el caso de referencia AC-S1-05 con precio de venta $7.50", () => {
    const result = calculateDishPricing({ salePrice: "7.50", minMarginPct: "30", lines: [carne] });

    // Costo = 250 × (0.0095 ÷ 0.9) = 2.6388… (BR-10, BR-13).
    expect(money(result.cost)).toBe("2.64");
    // Ganancia = 7.50 − 2.6388…; margen = ganancia ÷ 7.50 × 100 (BR-17).
    expect(money(result.grossProfit)).toBe("4.86");
    expect(percentage(result.marginPct)).toBe("64.8");
    // Precio sugerido = costo ÷ (1 − 30/100) (BR-19).
    expect(money(result.suggestedPrice)).toBe("3.77");
    expect(result.belowMinMargin).toBe(false);
    expect(result.missing).toEqual([]);
  });

  it("BR-17 admite ganancia y margen negativos cuando el costo supera el precio", () => {
    const result = calculateDishPricing({ salePrice: "2.00", minMarginPct: "30", lines: [carne] });

    expect(money(result.grossProfit)).toBe("-0.64");
    expect(percentage(result.marginPct)).toBe("-31.9");
    expect(result.belowMinMargin).toBe(true);
  });

  it("BR-22 está bajo el mínimo solo cuando el margen es estrictamente menor, comparado sin redondear", () => {
    // Precio 10 y costo 7 dan exactamente 30 %: no está por debajo del mínimo.
    const alMinimo = calculateDishPricing({
      salePrice: "10",
      minMarginPct: "30",
      lines: [
        {
          ingredientId: "a",
          ingredientName: "A",
          netQuantityBase: "7",
          unitCostBase: "1",
          wastePct: "0",
        },
      ],
    });
    expect(percentage(alMinimo.marginPct)).toBe("30.0");
    expect(alMinimo.belowMinMargin).toBe(false);

    // Con costo 7.004 el margen es 29.96 %: se muestra como "30.0" (BR-02), pero
    // la comparación es exacta y el plato sigue estando bajo el mínimo.
    const porDebajo = calculateDishPricing({
      salePrice: "10",
      minMarginPct: "30",
      lines: [
        {
          ingredientId: "a",
          ingredientName: "A",
          netQuantityBase: "7.004",
          unitCostBase: "1",
          wastePct: "0",
        },
      ],
    });
    expect(porDebajo.marginPct?.toString()).toBe("29.96");
    expect(percentage(porDebajo.marginPct)).toBe("30.0");
    expect(porDebajo.belowMinMargin).toBe(true);
  });

  it("BR-08 sin el precio de un ingrediente no hay costo, margen ni precio sugerido", () => {
    const result = calculateDishPricing({
      salePrice: "7.50",
      minMarginPct: "30",
      lines: [
        carne,
        { ...carne, ingredientId: "huevo", ingredientName: "Huevo", unitCostBase: null },
      ],
    });

    expect(result.costStatus).toBe("INCOMPLETO");
    expect(result.cost).toBeNull();
    expect(result.missing).toEqual([{ ingredientId: "huevo", name: "Huevo" }]);
    expect(result).toMatchObject({ grossProfit: null, marginPct: null, suggestedPrice: null });
    expect(result.belowMinMargin).toBe(false);
  });

  it("BR-12 un plato sin receta no cuesta $0: queda incompleto y sin margen", () => {
    const result = calculateDishPricing({ salePrice: "7.50", minMarginPct: "30", lines: [] });

    expect(result).toEqual({
      costStatus: "INCOMPLETO",
      cost: null,
      lines: [],
      missing: [],
      grossProfit: null,
      marginPct: null,
      suggestedPrice: null,
      belowMinMargin: false,
    });
  });
});
