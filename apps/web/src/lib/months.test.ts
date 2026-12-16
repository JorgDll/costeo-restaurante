import { describe, expect, it } from "vitest";
import { currentMonth, formatMonth, monthStart, shiftMonth } from "./months";

describe("meses de calendario", () => {
  it("toma el mes del calendario de Panamá, sin importar la zona del navegador", () => {
    expect(currentMonth(new Date("2026-12-17T01:00:00Z"))).toBe("2026-12");
    // 02:00 UTC del 1 de enero todavía es 31 de diciembre en Panamá (UTC-5).
    expect(currentMonth(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12");
    expect(currentMonth(new Date("2027-01-01T05:00:00Z"))).toBe("2027-01");
  });

  it("mueve el mes cruzando el año", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-06", 0)).toBe("2026-06");
    expect(shiftMonth("2026-06", -18)).toBe("2024-12");
  });

  it("rechaza un mes mal formado al moverlo", () => {
    expect(() => shiftMonth("2026-13", 1)).toThrow(RangeError);
  });

  it("escribe el mes en español", () => {
    expect(formatMonth("2026-12")).toBe("diciembre de 2026");
    expect(formatMonth("2027-03")).toBe("marzo de 2027");
    expect(formatMonth("raro")).toBe("raro");
  });

  it("da el primer día del mes", () => {
    expect(monthStart("2026-12")).toBe("2026-12-01");
  });
});

describe("monthEnd", () => {
  it("devuelve el último día del mes, también en febrero bisiesto", async () => {
    const { monthEnd } = await import("./months");
    expect(monthEnd("2026-12")).toBe("2026-12-31");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(() => monthEnd("2026-13")).toThrow(RangeError);
  });
});
