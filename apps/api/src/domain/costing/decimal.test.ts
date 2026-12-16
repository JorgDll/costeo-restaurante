import GlobalDecimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  Decimal,
  nonNegativeDecimal,
  positiveDecimal,
  serializeMoney,
  serializePercentage,
  serializeQuantity,
  serializeStoredPercentage,
  serializeStoredUnitCost,
} from "./decimal";
import { CostingError } from "./errors";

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

  it("BR-02 serializa cantidades con 3 decimales y porcentajes guardados con 2", () => {
    expect(serializeQuantity("5000")).toBe("5000.000");
    expect(serializeQuantity("5000.0005")).toBe("5000.001");
    expect(serializeQuantity("-0.0005")).toBe("-0.001");
    expect(serializeStoredPercentage("12")).toBe("12.00");
    expect(serializeStoredPercentage("8.5")).toBe("8.50");
    expect(serializeStoredPercentage("0.125")).toBe("0.13");
  });

  it("BR-02/BR-05 guarda el costo unitario con los 6 decimales de numeric(14,6)", () => {
    expect(serializeStoredUnitCost("0.0095")).toBe("0.009500");
    // Half-up en el 6º decimal: 0.0006666… → 0.000667; 0.0000005 → 0.000001.
    expect(serializeStoredUnitCost("0.0006666666")).toBe("0.000667");
    expect(serializeStoredUnitCost("0.0000005")).toBe("0.000001");
    expect(serializeStoredUnitCost("1234567.89")).toBe("1234567.890000");
  });

  it("BR-05 rechaza el costo que redondeado a 6 decimales sería 0.000000", () => {
    // $0.01 ÷ 20 000 000 g = 0.0000000005/g: la columna guardaría 0.
    expect(() => serializeStoredUnitCost("0.0000000005")).toThrow(
      expect.objectContaining({ rule: "BR-05", origin: "input" }),
    );
    // Por debajo del half-up del 6º decimal también cae a 0.000000.
    expect(() => serializeStoredUnitCost("0.0000004")).toThrow(CostingError);
    expect(() => serializeStoredUnitCost("0")).toThrow(CostingError);
  });

  it("marca el origen del dato para que la capa HTTP no culpe al cliente (refs #6)", () => {
    // Los validadores aceptan datos del cliente (input → 400)…
    expect(() => positiveDecimal("0", "quantity", "BR-05", "input")).toThrow(
      expect.objectContaining({ rule: "BR-05", origin: "input" }),
    );
    // …y por defecto tratan el dato como ya guardado (stored → 500).
    expect(() => nonNegativeDecimal("-1", "minStock", "BR-02")).toThrow(
      expect.objectContaining({ origin: "stored" }),
    );
    // Los serializadores solo leen datos persistidos: stored.
    expect(() => serializeMoney("no-es-decimal")).toThrow(
      expect.objectContaining({ origin: "stored" }),
    );
  });
});
