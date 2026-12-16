import { describe, expect, it } from "vitest";
import { serializeMoney } from "../costing/decimal";
import {
  calculateFixedExpenses,
  type FixedExpenseInput,
  isInForce,
  monthlyAmount,
} from "./fixed-expenses";

/** UT-OPX-02: gastos fijos del mes (AC-S3-03, BR-30). */

function expense(overrides: Partial<FixedExpenseInput> = {}): FixedExpenseInput {
  return {
    id: "g1",
    amount: "1200.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
    endsOn: null,
    active: true,
    ...overrides,
  };
}

describe("UT-OPX-02: gastos fijos (BR-30)", () => {
  it("BR-30 un gasto mensual aporta su monto cada mes de vigencia", () => {
    expect(serializeMoney(monthlyAmount(expense(), "2026-12"))).toBe("1200.00");
  });

  it("AC-S3-03 un gasto anual aporta monto ÷ 12 por mes", () => {
    const anual = expense({ amount: "240.00", periodicity: "ANUAL" });
    expect(serializeMoney(monthlyAmount(anual, "2026-12"))).toBe("20.00");
    // $100 ÷ 12 = 8.3333… sin redondear antes de sumar.
    const raro = expense({ amount: "100.00", periodicity: "ANUAL" });
    expect(serializeMoney(monthlyAmount(raro, "2026-12"))).toBe("8.33");
  });

  it("AC-S3-03 los 12 meses de un gasto anual suman el monto anual", () => {
    const anual = expense({ amount: "100.00", periodicity: "ANUAL" });
    const total = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).reduce(
      (sum, mm) => sum.plus(monthlyAmount(anual, `2026-${mm}`)),
      monthlyAmount(anual, "2025-12"),
    );
    // 2025-12 está fuera de vigencia (0): quedan los 12 meses de 2026.
    expect(total.toFixed(2)).toBe("100.00");
  });

  it("AC-S3-03 antes del inicio no cuenta", () => {
    const futuro = expense({ startsOn: "2027-01-15" });
    expect(isInForce(futuro, "2026-12")).toBe(false);
    expect(monthlyAmount(futuro, "2026-12").isZero()).toBe(true);
  });

  it("AC-S3-03 un mes cuenta entero si la vigencia toca alguno de sus días", () => {
    const desdeElFinal = expense({ startsOn: "2026-12-31" });
    expect(isInForce(desdeElFinal, "2026-12")).toBe(true);
    expect(isInForce(desdeElFinal, "2026-11")).toBe(false);
  });

  it("AC-S3-03 después del fin no cuenta, pero el mes del fin sí", () => {
    const termina = expense({ endsOn: "2026-06-01" });
    expect(isInForce(termina, "2026-06")).toBe(true);
    expect(isInForce(termina, "2026-07")).toBe(false);
  });

  it("un gasto desactivado sin fin no cuenta; con fin cuenta hasta él", () => {
    expect(isInForce(expense({ active: false }), "2026-12")).toBe(false);
    const cerrado = expense({ active: false, endsOn: "2026-08-10" });
    expect(isInForce(cerrado, "2026-08")).toBe(true);
    expect(isInForce(cerrado, "2026-09")).toBe(false);
  });

  it("AC-S3-03 el total del mes suma solo lo vigente", () => {
    const result = calculateFixedExpenses("2026-12", [
      expense({ id: "alquiler", amount: "1200.00" }),
      expense({ id: "licencia", amount: "240.00", periodicity: "ANUAL" }),
      expense({ id: "viejo", amount: "500.00", endsOn: "2026-03-31" }),
      expense({ id: "futuro", amount: "99.00", startsOn: "2027-02-01" }),
    ]);
    expect(serializeMoney(result.total)).toBe("1220.00");
    expect(result.lines.map((l) => [l.id, l.inForce])).toEqual([
      ["alquiler", true],
      ["licencia", true],
      ["viejo", false],
      ["futuro", false],
    ]);
  });

  it("sin gastos el total es 0", () => {
    expect(serializeMoney(calculateFixedExpenses("2026-12", []).total)).toBe("0.00");
  });
});
