import { describe, expect, it } from "vitest";
import { composeOperatingCost } from "./operating-cost";

describe("UT-REP-03: costo operativo del mes (BR-31, BR-32)", () => {
  it("BR-31 total = ingredientes + personal + gastos fijos, con pesos de cada uno", () => {
    const result = composeOperatingCost({
      ingredients: "4820.35",
      payroll: "6543.60",
      fixedExpenses: "2150.00",
    });
    expect(result.total).toBe("13513.95");
    expect(result.breakdownPct).toEqual({
      ingredients: "35.7",
      payroll: "48.4",
      fixedExpenses: "15.9",
    });
  });

  it("BR-02 redondea cada componente half-up y el total es la suma de lo mostrado", () => {
    const result = composeOperatingCost({
      ingredients: "0.005",
      payroll: "0.004999",
      fixedExpenses: "0.125",
    });
    expect(result.ingredients).toBe("0.01");
    expect(result.payroll).toBe("0.00");
    expect(result.fixedExpenses).toBe("0.13");
    expect(result.total).toBe("0.14");
  });

  it("con todo en cero los pesos son 0.0 (sin dividir entre cero)", () => {
    const result = composeOperatingCost({ ingredients: "0", payroll: "0", fixedExpenses: "0" });
    expect(result.total).toBe("0.00");
    expect(result.breakdownPct).toEqual({
      ingredients: "0.0",
      payroll: "0.0",
      fixedExpenses: "0.0",
    });
  });

  it("rechaza componentes negativos", () => {
    expect(() =>
      composeOperatingCost({ ingredients: "-1", payroll: "0", fixedExpenses: "0" }),
    ).toThrow();
  });
});
