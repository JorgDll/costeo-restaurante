import { describe, expect, it } from "vitest";
import { serializeMoney } from "./decimal";
import { calculateDishCost, calculateRecipeLineCost } from "./dish-cost";

const meatLine = {
  ingredientId: "carne-res",
  ingredientName: "Carne de res",
  netQuantityBase: "250",
  unitCostBase: "0.0095",
  wastePct: "10",
} as const;

describe("UT-COST-05 costo del plato", () => {
  it("BR-13 resuelve AC-S1-05: carne 250 g a $0.0095/g con 10 % da $2.64", () => {
    const lineCost = calculateRecipeLineCost(meatLine);
    const result = calculateDishCost([meatLine]);

    expect(serializeMoney(lineCost)).toBe("2.64");
    expect(result.costStatus).toBe("COMPLETO");
    expect(result.cost === null ? null : serializeMoney(result.cost)).toBe("2.64");
    expect(result.missing).toEqual([]);
  });

  it("BR-13 suma las líneas sin redondeos intermedios", () => {
    const onionLine = {
      ingredientId: "cebolla",
      ingredientName: "Cebolla",
      netQuantityBase: "60",
      unitCostBase: "0.0012",
      wastePct: "12",
    } as const;
    const result = calculateDishCost([meatLine, onionLine]);

    // Redondear primero el costo efectivo de la carne a 4 decimales produciría $2.65, no $2.64.
    expect(result.lines[0]?.lineCost?.toFixed(12)).toBe("2.638888888889");
    expect(result.lines[1]?.lineCost?.toFixed(12)).toBe("0.081818181818");
    expect(result.cost === null ? null : serializeMoney(result.cost)).toBe("2.72");
  });
});

describe("UT-COST-07 costo incompleto", () => {
  it("BR-08 devuelve INCOMPLETO, cost null e identifica el ingrediente sin precio", () => {
    const result = calculateDishCost([
      meatLine,
      {
        ingredientId: "huevo",
        ingredientName: "Huevo",
        netQuantityBase: "1",
        unitCostBase: null,
        wastePct: "0",
      },
    ]);

    expect(result.costStatus).toBe("INCOMPLETO");
    expect(result.cost).toBeNull();
    expect(result.missing).toEqual([{ ingredientId: "huevo", name: "Huevo" }]);
    expect(result.lines[0]?.lineCost).not.toBeNull();
    expect(result.lines[1]).toMatchObject({
      unitCostBase: null,
      effectiveUnitCost: null,
      lineCost: null,
    });
  });
});
