import { describe, expect, it } from "vitest";
import { previewStockAfter, toBaseQuantity } from "./preview";

describe("WT-INV-01: vista previa del stock (decimal exacto)", () => {
  it("BR-04 convierte la cantidad a unidad base sin flotantes", () => {
    expect(toBaseQuantity("0.5", "KG")).toBe("500");
    expect(toBaseQuantity("1,25", "L")).toBe("1250");
    expect(toBaseQuantity("0.1", "G")).toBe("0.1");
    expect(toBaseQuantity("0", "KG")).toBeNull();
    expect(toBaseQuantity("-3", "G")).toBeNull();
    expect(toBaseQuantity("abc", "G")).toBeNull();
  });

  it("BR-21b estima el stock restante y marca el que quedaría negativo", () => {
    expect(previewStockAfter("1000.000", "150", "G", -1)).toBe("850");
    expect(previewStockAfter("1000.000", "0.25", "KG", 1)).toBe("1250");
    // 0.3 - 0.1 con flotantes da 0.19999999999999998: aquí es exacto.
    expect(previewStockAfter("0.3", "0.1", "G", -1)).toBe("0.2");
    expect(previewStockAfter("100.000", "1.5", "KG", -1)).toBe("-1400");
    expect(previewStockAfter("100.000", "", "G", -1)).toBeNull();
  });
});
