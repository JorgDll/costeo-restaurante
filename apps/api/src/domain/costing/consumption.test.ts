import { describe, expect, it } from "vitest";
import { calculateGrossConsumption } from "./consumption";

describe("UT-INV-01 consumo al pasar a cocina", () => {
  it("BR-21 calcula cantidad neta ÷ rendimiento × porciones", () => {
    const result = calculateGrossConsumption({
      netQuantityBase: "250",
      wastePct: "20",
      portions: "2",
    });

    expect(result.toString()).toBe("625");
  });

  it("BR-21 conserva la precisión para consumos con decimales periódicos", () => {
    const result = calculateGrossConsumption({
      netQuantityBase: "250",
      wastePct: "10",
      portions: "3",
    });

    expect(result.toFixed(4)).toBe("833.3333");
  });

  it("BR-21 exige porciones enteras y mayores que cero", () => {
    for (const portions of ["0", "1.5"]) {
      expect(() =>
        calculateGrossConsumption({ netQuantityBase: "250", wastePct: "10", portions }),
      ).toThrow(expect.objectContaining({ rule: "BR-21" }));
    }
  });
});
