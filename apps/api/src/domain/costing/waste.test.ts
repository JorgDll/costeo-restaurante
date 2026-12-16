import { describe, expect, it } from "vitest";
import { calculateEffectiveUnitCost, getYieldFactor, validateWastePercentage } from "./waste";

describe("UT-COST-04 merma", () => {
  it("BR-10 aplica 10 % de merma a una cebolla de $0.0012/g", () => {
    const cost = calculateEffectiveUnitCost("0.0012", "10");

    expect(cost.toFixed(12)).toBe("0.001333333333");
    expect(getYieldFactor("10").toString()).toBe("0.9");
  });

  it("BR-10 conserva el costo cuando la merma es cero", () => {
    expect(calculateEffectiveUnitCost("0.0095", "0").toString()).toBe("0.0095");
    expect(validateWastePercentage("0").toString()).toBe("0");
  });

  it("BR-09 rechaza mermas negativas o mayores o iguales a 100 %", () => {
    for (const wastePct of ["-0.01", "100", "100.01"]) {
      expect(() => calculateEffectiveUnitCost("0.0095", wastePct)).toThrow(
        expect.objectContaining({ rule: "BR-09" }),
      );
    }
  });
});
