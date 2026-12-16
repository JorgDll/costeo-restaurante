import { describe, expect, it } from "vitest";
import { CostingError } from "../costing/errors";
import { applicableTaxRate, calculateInvoiceTotals } from "./totals";

// Ejemplo de docs/API.md: 2 × Ropa vieja a $7.50 y 1 × Sancocho a $5.00.
const LINES = [
  { portions: 2, unitPrice: "7.50", unitCost: "3.418000" },
  { portions: 1, unitPrice: "5.00", unitCost: "1.853333" },
];

describe("UT-FAC-01: totales de la factura simulada (BR-34)", () => {
  it("BR-34 sin alcohol la comida está exenta: impuesto 0 % y total = subtotal", () => {
    const totals = calculateInvoiceTotals(LINES, { sellsAlcohol: false, taxRatePct: "7.00" });
    expect(totals.subtotal.toFixed(2)).toBe("20.00");
    expect(totals.taxRatePct.toFixed(2)).toBe("0.00");
    expect(totals.taxAmount.toFixed(2)).toBe("0.00");
    expect(totals.total.toFixed(2)).toBe("20.00");
  });

  it("BR-34 con alcohol aplica la tasa configurada (7 % por defecto)", () => {
    const totals = calculateInvoiceTotals(LINES, { sellsAlcohol: true, taxRatePct: "7.00" });
    expect(totals.taxRatePct.toFixed(2)).toBe("7.00");
    expect(totals.taxAmount.toFixed(2)).toBe("1.40");
    expect(totals.total.toFixed(2)).toBe("21.40");
  });

  it("BR-34 la tasa configurada puede ser otra y el impuesto se redondea half-up una sola vez", () => {
    // 3 × $3.35 = $10.05; 7.5 % = 0.75375 → $0.75; 10.5 % = 1.05525 → $1.06.
    const lines = [{ portions: 3, unitPrice: "3.35", unitCost: "1" }];
    const a = calculateInvoiceTotals(lines, { sellsAlcohol: true, taxRatePct: "7.50" });
    expect(a.taxAmount.toFixed(2)).toBe("0.75");
    expect(a.total.toFixed(2)).toBe("10.80");
    const b = calculateInvoiceTotals(lines, { sellsAlcohol: true, taxRatePct: "10.50" });
    expect(b.taxAmount.toFixed(2)).toBe("1.06");
    // Medio centavo exacto: 1 × $0.10 al 5 % = 0.005 → 0.01 (half-up, BR-02).
    const half = calculateInvoiceTotals([{ portions: 1, unitPrice: "0.10", unitCost: "0" }], {
      sellsAlcohol: true,
      taxRatePct: "5",
    });
    expect(half.taxAmount.toFixed(2)).toBe("0.01");
  });

  it("BR-35 líneas con los valores congelados: subtotal y costo por línea exactos", () => {
    const totals = calculateInvoiceTotals(LINES, { sellsAlcohol: false, taxRatePct: "7" });
    expect(totals.lines.map((line) => line.lineSubtotal.toFixed(2))).toEqual(["15.00", "5.00"]);
    expect(totals.lines.map((line) => line.lineCost.toFixed(6))).toEqual(["6.836000", "1.853333"]);
    expect(totals.cost.toFixed(6)).toBe("8.689333");
  });

  it("BR-02 rechaza porciones no enteras, montos negativos y una tasa mayor que 100", () => {
    const settings = { sellsAlcohol: false, taxRatePct: "0" };
    expect(() =>
      calculateInvoiceTotals([{ portions: 1.5, unitPrice: "1", unitCost: "1" }], settings),
    ).toThrow(CostingError);
    expect(() =>
      calculateInvoiceTotals([{ portions: 0, unitPrice: "1", unitCost: "1" }], settings),
    ).toThrow(CostingError);
    expect(() =>
      calculateInvoiceTotals([{ portions: 1, unitPrice: "-1", unitCost: "1" }], settings),
    ).toThrow(CostingError);
    expect(() => applicableTaxRate({ sellsAlcohol: true, taxRatePct: "100.01" })).toThrow(
      CostingError,
    );
    expect(applicableTaxRate({ sellsAlcohol: true, taxRatePct: "100" }).toFixed(2)).toBe("100.00");
  });

  it("una factura sin líneas da cero (el servicio no la emite)", () => {
    const totals = calculateInvoiceTotals([], { sellsAlcohol: true, taxRatePct: "7" });
    expect(totals.total.toFixed(2)).toBe("0.00");
  });
});
