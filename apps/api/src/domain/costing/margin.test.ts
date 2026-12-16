import { describe, expect, it } from "vitest";
import { serializeMoney, serializePercentage } from "./decimal";
import { calculateMargin, calculateSuggestedPrice } from "./margin";

describe("UT-COST-06 margen", () => {
  it("BR-17 calcula ganancia bruta y margen sobre el precio sin impuesto", () => {
    const result = calculateMargin("7.50", "3.42");

    expect(serializeMoney(result.grossProfit)).toBe("4.08");
    expect(serializePercentage(result.marginPct)).toBe("54.4");
    expect(serializePercentage("30.05")).toBe("30.1");
  });

  it("BR-17 admite un margen negativo cuando el costo supera el precio", () => {
    const result = calculateMargin("4.00", "5.00");

    expect(serializeMoney(result.grossProfit)).toBe("-1.00");
    expect(result.marginPct.toString()).toBe("-25");
  });

  it("BR-19 sugiere costo ÷ (1 − margen mínimo/100) con 30 % por defecto", () => {
    const suggested = calculateSuggestedPrice("3.42");

    expect(serializeMoney(suggested)).toBe("4.89");
    expect(calculateSuggestedPrice("3.42", "50").toString()).toBe("6.84");
  });

  it("BR-19 rechaza un margen mínimo de 100 % porque anula el divisor", () => {
    expect(() => calculateSuggestedPrice("3.42", "100")).toThrow(
      expect.objectContaining({ rule: "BR-19" }),
    );
  });
});
