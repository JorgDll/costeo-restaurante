import { describe, expect, it } from "vitest";
import { InvalidMovementError, normalizeMovement } from "../src/domain/inventory/movements";

const base = { ingredientId: "i1", reason: "Conteo" };

describe("UT-INV-03: normalización de movimientos (BR-20, BR-21b)", () => {
  it("BR-02 redondea a 3 decimales half-up, también los negativos", () => {
    expect(
      normalizeMovement({ ...base, type: "SALIDA_MERMA", quantityBase: "-0.0005" }).quantityBase,
    ).toBe("-0.001");
    expect(
      normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "2.3454" }).quantityBase,
    ).toBe("2.345");
    expect(normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "-10" }).quantityBase).toBe(
      "-10.000",
    );
  });

  it("BR-20 rechaza lo que queda en 0 tras redondear", () => {
    expect(() => normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "0.0004" })).toThrow(
      InvalidMovementError,
    );
    expect(() => normalizeMovement({ ...base, type: "SALIDA_MERMA", quantityBase: "0" })).toThrow(
      InvalidMovementError,
    );
  });

  it("BR-20 el signo depende del tipo y el ajuste lleva motivo", () => {
    expect(() => normalizeMovement({ ...base, type: "SALIDA_MERMA", quantityBase: "5" })).toThrow(
      /negativa/,
    );
    expect(() =>
      normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "5", reason: "  " }),
    ).toThrow(/motivo/);
    expect(normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "5" }).quantityBase).toBe(
      "5.000",
    );
  });

  it("BR-21 la salida por preparación exige su línea de orden", () => {
    const salida = { ...base, type: "SALIDA_PREPARACION", quantityBase: "-5" };
    expect(() => normalizeMovement(salida)).toThrow(/línea de orden/);
    expect(() => normalizeMovement({ ...salida, orderLineId: "" })).toThrow(/línea de orden/);
    expect(normalizeMovement({ ...salida, orderLineId: "l1" }).orderLineId).toBe("l1");
  });

  it("BR-20 la ENTRADA no se crea a mano y la cantidad debe ser decimal", () => {
    expect(() => normalizeMovement({ ...base, type: "ENTRADA", quantityBase: "5" })).toThrow(
      /compra/,
    );
    expect(() => normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "abc" })).toThrow(
      /decimal/,
    );
    expect(() => normalizeMovement({ ...base, type: "AJUSTE", quantityBase: "Infinity" })).toThrow(
      /decimal/,
    );
  });
});
