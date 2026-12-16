import { describe, expect, it } from "vitest";
import {
  hasAtMostDecimals,
  isPositiveDecimal,
  marginLevel,
  previewMargin,
  previewPurchaseUnitCost,
  previewRecipe,
} from "./decimal";

describe("vista previa de la compra", () => {
  it("BR-05: 5 kg a $47.50 → $0.0095 por g", () => {
    expect(previewPurchaseUnitCost("47.50", "5", "KG")).toBe("0.0095");
  });

  it("BR-04: 2 L a $5.90 → $0.0030 por ml (half-up)", () => {
    expect(previewPurchaseUnitCost("5.90", "2", "L")).toBe("0.0030");
  });

  it("BR-05: sin cantidad, con cero o con texto no hay vista previa", () => {
    expect(previewPurchaseUnitCost("47.50", "", "KG")).toBeNull();
    expect(previewPurchaseUnitCost("0", "5", "KG")).toBeNull();
    expect(previewPurchaseUnitCost("abc", "5", "KG")).toBeNull();
  });

  it("BR-02: no usa punto flotante (0.1 + 0.2)", () => {
    expect(previewPurchaseUnitCost("0.30", "1", "G")).toBe("0.3000");
  });

  it("acepta coma decimal", () => {
    expect(previewPurchaseUnitCost("47,50", "5", "KG")).toBe("0.0095");
    expect(isPositiveDecimal("1,5")).toBe(true);
  });
});

describe("vista previa de la receta", () => {
  it("BR-13: suma cantidad × costo efectivo sin redondeos intermedios", () => {
    const preview = previewRecipe([
      { quantity: "250", effectiveUnitCost: "0.0106" },
      { quantity: "60", effectiveUnitCost: "0.0014" },
    ]);
    expect(preview.lineCosts).toEqual(["2.65", "0.08"]);
    expect(preview.cost).toBe("2.73");
    expect(preview.incomplete).toBe(false);
  });

  it("usa el costo de línea guardado por la API cuando la línea no cambió", () => {
    const preview = previewRecipe([
      { quantity: "250", effectiveUnitCost: "0.0106", savedLineCost: "2.64" },
      { quantity: "60", effectiveUnitCost: "0.0014", savedLineCost: "0.08" },
    ]);
    expect(preview.cost).toBe("2.72");
  });

  it("BR-08: un ingrediente sin precio deja el costo incompleto, nunca $0", () => {
    const preview = previewRecipe([
      { quantity: "250", effectiveUnitCost: "0.0106" },
      { quantity: "10", effectiveUnitCost: null },
    ]);
    expect(preview.incomplete).toBe(true);
    expect(preview.cost).toBeNull();
    expect(preview.lineCosts[1]).toBeNull();
  });

  it("sin líneas o con una cantidad pendiente no hay total", () => {
    expect(previewRecipe([]).cost).toBeNull();
    expect(previewRecipe([{ quantity: "", effectiveUnitCost: "0.01" }]).cost).toBeNull();
  });
});

describe("margen estimado", () => {
  it("BR-17: margen = (precio − costo) ÷ precio × 100, 1 decimal", () => {
    expect(previewMargin("7.50", "3.42", "30")).toEqual({
      grossProfit: "4.08",
      margin: "54.4",
      belowMinMargin: false,
    });
  });

  it("BR-17: admite margen negativo y BR-22 lo marca bajo el mínimo", () => {
    const result = previewMargin("3.00", "3.60", "30");
    expect(result.margin).toBe("-20.0");
    expect(result.belowMinMargin).toBe(true);
  });

  it("nivel: bajo el mínimo (lo decide la API), cerca (≤ mínimo + 5 pp) o bien", () => {
    expect(marginLevel("29.9", "30.0", true)).toBe("bad");
    expect(marginLevel("34.9", "30.0", false)).toBe("warn");
    expect(marginLevel("35.0", "30.0", false)).toBe("ok");
  });
});

describe("validación de decimales", () => {
  it("cuenta los decimales del texto", () => {
    expect(hasAtMostDecimals("1.250", 3)).toBe(true);
    expect(hasAtMostDecimals("1.2501", 3)).toBe(false);
    expect(isPositiveDecimal("0")).toBe(false);
    expect(isPositiveDecimal("-1")).toBe(false);
  });
});
