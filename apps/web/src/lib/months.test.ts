import { describe, expect, it } from "vitest";
import { currentMonth, formatMonth, monthStart, shiftMonth } from "./months";

describe("meses de calendario", () => {
  it("toma el mes de la fecha local", () => {
    expect(currentMonth(new Date(2026, 11, 16, 20, 0))).toBe("2026-12");
    expect(currentMonth(new Date(2027, 0, 1))).toBe("2027-01");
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
