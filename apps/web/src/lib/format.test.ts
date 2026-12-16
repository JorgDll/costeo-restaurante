import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatMargin,
  formatMoney,
  formatQuantity,
  formatUnitCost,
  formatWastePct,
  todayIso,
} from "./format";

/** Quita espacios duros para comparar sin depender del separador de Intl. */
const plain = (s: string) => s.replace(/ | /g, " ");

describe("formato de cifras (BR-01, BR-02)", () => {
  it("BR-01: montos en dólares con símbolo $ y 2 decimales", () => {
    expect(formatMoney("1234.5")).toBe("$1,234.50");
    expect(formatMoney("3.42")).toBe("$3.42");
  });

  it("BR-02: costo por unidad base con 4 decimales", () => {
    expect(formatUnitCost("0.0095")).toBe("$0.0095");
  });

  it("BR-02: margen con 1 decimal y negativos", () => {
    expect(plain(formatMargin("54.4"))).toBe("54.4 %");
    expect(plain(formatMargin("-20"))).toMatch(/-20\.0 %/);
  });

  it("cantidades sin ceros de relleno y con su unidad", () => {
    expect(plain(formatQuantity("250.000", "G"))).toBe("250 g");
    expect(plain(formatQuantity("5000.000", "ML"))).toBe("5,000 ml");
    expect(plain(formatWastePct("12.00"))).toBe("12 %");
  });

  it("fechas de calendario sin corrimiento por zona horaria", () => {
    expect(formatDate("2026-12-08")).toMatch(/^8 dic/);
  });
});

describe("hoy en Panamá (BR-27)", () => {
  it("todayIso usa el día de calendario de America/Panama", () => {
    expect(todayIso(new Date("2026-12-17T03:00:00Z"))).toBe("2026-12-16");
    expect(todayIso(new Date("2026-12-17T05:00:00Z"))).toBe("2026-12-17");
  });
});
