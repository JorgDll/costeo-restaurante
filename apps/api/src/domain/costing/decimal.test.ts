import GlobalDecimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { Decimal, serializeMoney, serializePercentage } from "./decimal";

describe("UT-COST-09 configuración decimal y serialización", () => {
  it("BR-02 aísla la precisión y el redondeo del Decimal global", () => {
    const originalPrecision = GlobalDecimal.precision;
    const originalRounding = GlobalDecimal.rounding;

    try {
      GlobalDecimal.set({ precision: 5, rounding: GlobalDecimal.ROUND_DOWN });

      expect(new Decimal("1").dividedBy("3").toFixed(12)).toBe("0.333333333333");
      expect(serializeMoney("1.005")).toBe("1.01");
    } finally {
      GlobalDecimal.set({ precision: originalPrecision, rounding: originalRounding });
    }
  });

  it("BR-02 redondea half-up dinero y porcentajes negativos solo al serializar (AC-S1-06)", () => {
    expect(serializeMoney("-0.005")).toBe("-0.01");
    expect(serializePercentage("-0.05")).toBe("-0.1");
  });
});
