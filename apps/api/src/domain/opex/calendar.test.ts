import { describe, expect, it } from "vitest";
import { activeDaysInMonth, daysInMonth, monthEnd, monthOf, monthStart } from "./calendar";

describe("calendario de meses (BR-28, BR-30)", () => {
  it("cuenta los días del mes, con febrero bisiesto", () => {
    expect(daysInMonth("2026-12")).toBe(31);
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-04")).toBe(30);
  });

  it("da el primer y el último día del mes", () => {
    expect(monthStart("2026-02")).toBe("2026-02-01");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(monthOf("2026-12-08")).toBe("2026-12");
  });

  it("rechaza meses y fechas mal formados", () => {
    expect(() => daysInMonth("2026-13")).toThrow(RangeError);
    expect(() => monthStart("dic 2026")).toThrow(RangeError);
    expect(() => monthOf("2026-12")).toThrow(RangeError);
  });

  it("BR-28 cuenta ingreso y salida como días activos", () => {
    // Del 16 al 31 de diciembre: 16 días.
    expect(activeDaysInMonth("2026-12", "2026-12-16", null)).toBe(16);
    // Del 1 al 10: 10 días.
    expect(activeDaysInMonth("2026-12", "2025-01-01", "2026-12-10")).toBe(10);
    // Un solo día.
    expect(activeDaysInMonth("2026-12", "2026-12-05", "2026-12-05")).toBe(1);
    // Mes completo.
    expect(activeDaysInMonth("2026-12", "2025-01-01", null)).toBe(31);
  });

  it("no cuenta días si el intervalo no toca el mes", () => {
    expect(activeDaysInMonth("2026-12", "2027-01-01", null)).toBe(0);
    expect(activeDaysInMonth("2026-12", "2025-01-01", "2026-11-30")).toBe(0);
  });
});
