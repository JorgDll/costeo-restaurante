import { describe, expect, it } from "vitest";
import { evaluateMarginAlert, evaluateStockAlert, formatQuantityForMessage } from "./evaluate";

const margin = (
  marginPct: string | null,
  hasActiveAlert: boolean,
  overrides: Partial<Parameters<typeof evaluateMarginAlert>[0]> = {},
) =>
  evaluateMarginAlert({
    dishName: "Sancocho",
    dishActive: true,
    marginPct,
    minMarginPct: "30",
    hasActiveAlert,
    ...overrides,
  });

const stock = (
  stockValue: string,
  hasActiveAlert: boolean,
  overrides: Partial<Parameters<typeof evaluateStockAlert>[0]> = {},
) =>
  evaluateStockAlert({
    ingredientName: "Camarón",
    ingredientActive: true,
    stock: stockValue,
    minStock: "500",
    baseUnit: "g",
    hasActiveAlert,
    ...overrides,
  });

describe("evaluateMarginAlert", () => {
  it("BR-22 activa cuando el margen queda por debajo del mínimo", () => {
    const decision = margin("29.99", false);
    expect(decision.action).toBe("ACTIVATE");
    expect(decision.observedValue).toBe("29.99");
    expect(decision.threshold).toBe("30");
    expect(decision.message).toContain("«Sancocho»");
    expect(decision.message).toContain("30.0 %");
  });

  it("BR-22 con el margen igual al mínimo no activa y resuelve la activa", () => {
    expect(margin("30", false).action).toBe("NONE");
    expect(margin("30", true).action).toBe("RESOLVE");
    expect(margin("30.0000", true).action).toBe("RESOLVE");
  });

  it("BR-22 resuelve sola cuando el margen vuelve por encima", () => {
    const decision = margin("45.5", true);
    expect(decision.action).toBe("RESOLVE");
    expect(decision.message).toContain("volvió");
  });

  it("BR-24 no repite la alerta mientras siga activa", () => {
    expect(margin("10", true).action).toBe("REFRESH");
  });

  it("BR-02 compara sin redondear: 29.96 se muestra como 30.0 pero activa", () => {
    const decision = margin("29.96", false);
    expect(decision.action).toBe("ACTIVATE");
    expect(decision.message).toContain("30.0 %");
  });

  it("BR-02 un margen exacto de 29.999999999999999999 activa", () => {
    expect(margin("29.999999999999999999", false).action).toBe("ACTIVATE");
  });

  it("BR-22 acepta un margen negativo", () => {
    expect(margin("-12.5", false).action).toBe("ACTIVATE");
  });

  it("BR-22 solo aplica a platos activos: desactivado resuelve la activa y no activa", () => {
    expect(margin("5", false, { dishActive: false }).action).toBe("NONE");
    expect(margin("5", true, { dishActive: false }).action).toBe("RESOLVE");
    expect(margin(null, true, { dishActive: false }).observedValue).toBeNull();
  });

  it("BR-08 sin margen (costo incompleto) no activa ni resuelve", () => {
    expect(margin(null, false).action).toBe("NONE");
    const keep = margin(null, true);
    expect(keep.action).toBe("NONE");
    expect(keep.observedValue).toBeNull();
  });

  it("BR-18 un mínimo de 0 nunca activa con margen no negativo", () => {
    expect(margin("0", false, { minMarginPct: "0" }).action).toBe("NONE");
    expect(margin("-0.01", false, { minMarginPct: "0" }).action).toBe("ACTIVATE");
  });
});

describe("evaluateStockAlert", () => {
  it("BR-23 activa con el stock igual al mínimo", () => {
    const decision = stock("500", false);
    expect(decision.action).toBe("ACTIVATE");
    expect(decision.observedValue).toBe("500");
    expect(decision.threshold).toBe("500");
    expect(decision.message).toContain("es 500 g, igual o por debajo del mínimo de 500 g");
  });

  it("BR-23 el texto usa miles, sin ceros de relleno y la unidad en minúscula", () => {
    const decision = evaluateStockAlert({
      ingredientName: "Camarón",
      ingredientActive: true,
      stock: "10000",
      minStock: "10000",
      baseUnit: "G",
      hasActiveAlert: false,
    });
    expect(decision.message).toBe(
      "El stock de «Camarón» es 10,000 g, igual o por debajo del mínimo de 10,000 g.",
    );
    expect(decision.observedValue).toBe("10000");
  });
});

describe("formatQuantityForMessage", () => {
  it("BR-02 presenta sin perder exactitud", () => {
    expect(formatQuantityForMessage("0")).toBe("0");
    expect(formatQuantityForMessage("1250.500")).toBe("1,250.5");
    expect(formatQuantityForMessage("1234567.0004")).toBe("1,234,567");
    expect(formatQuantityForMessage("0.125")).toBe("0.125");
    expect(formatQuantityForMessage("-2500.25")).toBe("-2,500.25");
    expect(formatQuantityForMessage("-0.0001")).toBe("0");
  });

  it("BR-23 activa con el stock por debajo del mínimo y en cero", () => {
    expect(stock("499.999", false).action).toBe("ACTIVATE");
    expect(stock("0", false).action).toBe("ACTIVATE");
  });

  it("BR-23 no activa con el stock por encima del mínimo", () => {
    expect(stock("500.001", false).action).toBe("NONE");
  });

  it("BR-23 resuelve sola solo cuando el stock supera el mínimo", () => {
    expect(stock("500", true).action).toBe("REFRESH");
    const decision = stock("500.001", true);
    expect(decision.action).toBe("RESOLVE");
    expect(decision.message).toContain("volvió");
  });

  it("BR-24 no repite la alerta mientras siga activa", () => {
    expect(stock("100", true).action).toBe("REFRESH");
  });

  it("BR-23 con mínimo 0, el stock 0 activa (igual o por debajo)", () => {
    expect(stock("0", false, { minStock: "0" }).action).toBe("ACTIVATE");
    expect(stock("0.001", false, { minStock: "0" }).action).toBe("NONE");
  });

  it("BR-45 un ingrediente desactivado no activa y resuelve la activa", () => {
    expect(stock("0", false, { ingredientActive: false }).action).toBe("NONE");
    expect(stock("0", true, { ingredientActive: false }).action).toBe("RESOLVE");
  });
});
