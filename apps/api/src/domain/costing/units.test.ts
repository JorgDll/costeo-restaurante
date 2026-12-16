import { describe, expect, it } from "vitest";
import type { BaseUnit, PurchaseUnit } from "./index";
import { convertToBaseUnit, getConversionFactor } from "./index";

describe("UT-COST-01 unidades", () => {
  it("BR-04 convierte kg, g, L, ml y u con sus factores exactos", () => {
    const cases: readonly [PurchaseUnit, BaseUnit, string][] = [
      ["KG", "G", "1000"],
      ["G", "G", "1"],
      ["L", "ML", "1000"],
      ["ML", "ML", "1"],
      ["U", "U", "1"],
    ];

    for (const [unit, baseUnit, expected] of cases) {
      expect(convertToBaseUnit("1", unit, baseUnit).toString()).toBe(expected);
      expect(getConversionFactor(unit, baseUnit).toString()).toBe(expected);
    }
    expect(convertToBaseUnit("2.5", "KG", "G").toString()).toBe("2500");
    expect(convertToBaseUnit("0.75", "L", "ML").toString()).toBe("750");
  });

  it("BR-04 rechaza conversiones entre familias incompatibles", () => {
    const incompatibleCases: readonly [PurchaseUnit, BaseUnit][] = [
      ["L", "G"],
      ["KG", "ML"],
      ["U", "G"],
    ];

    for (const [unit, baseUnit] of incompatibleCases) {
      expect(() => convertToBaseUnit("1", unit, baseUnit)).toThrow(
        // La unidad la envía el cliente: 400 citando la regla (refs #6).
        expect.objectContaining({ rule: "BR-04", origin: "input" }),
      );
    }
  });
});
