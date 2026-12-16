import { describe, expect, it } from "vitest";
import { formatCurrency, formatPercent } from "../components/MetricCard";

/**
 * Pruebas para las utilidades de formato.
 * Los montos deben formatearse con Intl (locale es-PA o fallback).
 *
 * Nota: El formato exacto depende del runtime (Node vs happy-dom).
 * Las pruebas verifican que el valor formateado contenga el número correcto.
 */
describe("formatCurrency", () => {
  it("formatea cantidades positivas", () => {
    const result = formatCurrency(1234.56);
    expect(result).toMatch(/1[,.]234[,.]56/);
  });

  it("formatea cero", () => {
    const result = formatCurrency(0);
    expect(result).toMatch(/0[,.]00/);
  });

  it("formatea cantidades negativas", () => {
    const result = formatCurrency(-100);
    expect(result).toMatch(/100[,.]00/);
  });

  it("formatea cantidades grandes", () => {
    const result = formatCurrency(1000000);
    expect(result).toMatch(/1[,.]?000[,.]?000/);
  });

  it("redondea a 2 decimales", () => {
    expect(formatCurrency(10.999)).toMatch(/11[,.]00/);
    expect(formatCurrency(10.001)).toMatch(/10[,.]00/);
  });

  it("acepta string decimal (BR-02: Prisma.Decimal)", () => {
    // La API envía strings decimales; formatCurrency no debe hacer aritmética
    expect(formatCurrency("1234.56")).toMatch(/1[,.]234[,.]56/);
    expect(formatCurrency("0")).toMatch(/0[,.]00/);
    expect(formatCurrency("9.99")).toMatch(/9[,.]99/);
  });
});

describe("formatPercent", () => {
  it("formatea porcentajes", () => {
    const result = formatPercent(0.415);
    expect(result).toMatch(/41[,.]5/);
  });

  it("formatea cero", () => {
    const result = formatPercent(0);
    expect(result).toMatch(/0[,.]0/);
  });

  it("formatea 100%", () => {
    const result = formatPercent(1);
    expect(result).toMatch(/100/);
  });

  it("acepta decimales personalizados", () => {
    const result = formatPercent(0.4156, 2);
    expect(result).toMatch(/41[,.]56/);
  });
});
