import { describe, expect, it } from "vitest";
import { serializeBaseUnitCost } from "./decimal";
import { calculateUnitCostBase } from "./unit-cost";

describe("UT-COST-02 costo por unidad base", () => {
  it("BR-05 calcula 1 kg de carne a $9.50 como $0.0095/g", () => {
    const cost = calculateUnitCostBase({
      quantity: "1",
      unit: "KG",
      totalPrice: "9.50",
      baseUnit: "G",
    });

    expect(cost.toString()).toBe("0.0095");
    expect(serializeBaseUnitCost(cost)).toBe("0.0095");
    expect(serializeBaseUnitCost("0.00955")).toBe("0.0096");
  });

  it("BR-05 exige una cantidad comprada mayor que cero", () => {
    expect(() =>
      calculateUnitCostBase({
        quantity: "0",
        unit: "KG",
        totalPrice: "9.50",
        baseUnit: "G",
      }),
    ).toThrow(expect.objectContaining({ rule: "BR-05", origin: "input" }));
  });

  it("BR-05 exige un precio pagado mayor que cero: lo recibido sin costo es un ajuste", () => {
    for (const totalPrice of ["0", "0.00", "-1"]) {
      expect(() =>
        calculateUnitCostBase({ quantity: "1", unit: "KG", totalPrice, baseUnit: "G" }),
      ).toThrow(expect.objectContaining({ rule: "BR-05", origin: "input" }));
    }
  });

  it("BR-05 rechaza valores decimales no válidos o infinitos", () => {
    expect(() =>
      calculateUnitCostBase({
        quantity: "no-es-decimal",
        unit: "KG",
        totalPrice: "9.50",
        baseUnit: "G",
      }),
    ).toThrow(expect.objectContaining({ rule: "BR-05", origin: "input" }));

    expect(() =>
      calculateUnitCostBase({
        quantity: "1",
        unit: "KG",
        totalPrice: "Infinity",
        baseUnit: "G",
      }),
    ).toThrow(expect.objectContaining({ rule: "BR-05", origin: "input" }));
  });
});
