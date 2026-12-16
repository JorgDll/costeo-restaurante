import { describe, expect, it } from "vitest";
import { serializeMoney } from "../costing/decimal";
import {
  calculatePayroll,
  employeeActiveDays,
  employeePayrollCost,
  employerContributions,
  hourlyPay,
  type PayrollEmployeeInput,
  type PayrollRates,
  proratedSalary,
} from "./payroll";

/** UT-OPX-01: costo de personal y cargas patronales (AC-S3-02, BR-28, BR-29). */

const RATES: PayrollRates = {
  cssPct: "13.25",
  eduInsurancePct: "1.50",
  occupationalRiskPct: "2.10",
};

function fijo(overrides: Partial<PayrollEmployeeInput> = {}): PayrollEmployeeInput {
  return {
    id: "e1",
    payType: "FIJO",
    monthlySalary: "900.00",
    hourlyRate: null,
    hiredAt: "2025-03-01",
    terminatedAt: null,
    active: true,
    hours: "0",
    ...overrides,
  };
}

function porHora(overrides: Partial<PayrollEmployeeInput> = {}): PayrollEmployeeInput {
  return {
    id: "e2",
    payType: "POR_HORA",
    monthlySalary: null,
    hourlyRate: "3.25",
    hiredAt: "2025-09-01",
    terminatedAt: null,
    active: true,
    hours: "80",
    ...overrides,
  };
}

describe("UT-OPX-01: salario fijo prorrateado (BR-28)", () => {
  it("BR-28 un mes completo paga el salario íntegro", () => {
    expect(serializeMoney(proratedSalary("900.00", 31, "2026-12"))).toBe("900.00");
  });

  it("BR-28 prorratea por días activos ÷ días del mes", () => {
    // $900 × 16 ÷ 31 = 464.516129… → 464.52
    expect(serializeMoney(proratedSalary("900.00", 16, "2026-12"))).toBe("464.52");
    // $900 × 10 ÷ 28 = 321.4285… → 321.43
    expect(serializeMoney(proratedSalary("900.00", 10, "2026-02"))).toBe("321.43");
  });

  it("BR-28 cuenta desde el ingreso con ambos extremos incluidos", () => {
    // Ingresa el 16 de diciembre: 16 días de 31.
    const line = employeePayrollCost(fijo({ hiredAt: "2026-12-16" }), "2026-12");
    expect(line.activeDays).toBe(16);
    expect(serializeMoney(line.cost)).toBe("464.52");
  });

  it("BR-28 deja de contar tras la salida, que cuenta como día activo", () => {
    const line = employeePayrollCost(fijo({ terminatedAt: "2026-12-10" }), "2026-12");
    expect(line.activeDays).toBe(10);
    expect(serializeMoney(line.cost)).toBe("290.32");
  });

  it("BR-28 un empleado que ya salió o aún no entra cuesta 0", () => {
    expect(employeePayrollCost(fijo({ terminatedAt: "2026-11-30" }), "2026-12").cost.isZero()).toBe(
      true,
    );
    expect(employeePayrollCost(fijo({ hiredAt: "2027-01-01" }), "2026-12").cost.isZero()).toBe(
      true,
    );
  });

  it("un empleado desactivado sin fecha de salida ya no suma su salario", () => {
    expect(employeeActiveDays(fijo({ active: false }), "2026-12")).toBe(0);
    expect(employeeActiveDays(fijo({ active: false, terminatedAt: "2026-12-10" }), "2026-12")).toBe(
      10,
    );
  });
});

describe("UT-OPX-01: empleado por hora (BR-26)", () => {
  it("BR-26 paga horas × tarifa sin redondear antes", () => {
    expect(serializeMoney(hourlyPay("80", "3.25"))).toBe("260.00");
    // 7.333 h × $3.25 = 23.83225 → 23.83
    expect(serializeMoney(hourlyPay("7.333", "3.25"))).toBe("23.83");
  });

  it("BR-26 ignora el prorrateo: cuentan solo las horas", () => {
    const line = employeePayrollCost(porHora({ hiredAt: "2026-12-20" }), "2026-12");
    expect(serializeMoney(line.cost)).toBe("260.00");
    expect(line.hours.toString()).toBe("80");
  });

  it("rechaza un empleado sin el monto de su tipo de pago", () => {
    expect(() => employeePayrollCost(fijo({ monthlySalary: null }), "2026-12")).toThrow(/BR-26/);
    expect(() => employeePayrollCost(porHora({ hourlyRate: null }), "2026-12")).toThrow(/BR-26/);
  });
});

describe("UT-OPX-01: cargas patronales (BR-29)", () => {
  it("AC-S3-02 planilla $5,600.00 → cargas $943.60 → total $6,543.60", () => {
    const contributions = employerContributions("5600.00", RATES);
    expect(serializeMoney(contributions.css.amount)).toBe("742.00");
    expect(serializeMoney(contributions.eduInsurance.amount)).toBe("84.00");
    expect(serializeMoney(contributions.occupationalRisk.amount)).toBe("117.60");
    expect(serializeMoney(contributions.total)).toBe("943.60");
  });

  it("BR-29 usa los porcentajes configurados, no valores fijos", () => {
    const contributions = employerContributions("1000", {
      cssPct: "10",
      eduInsurancePct: "0",
      occupationalRiskPct: "5.5",
    });
    expect(serializeMoney(contributions.total)).toBe("155.00");
  });
});

describe("UT-OPX-01: planilla del mes (BR-28, BR-29)", () => {
  it("AC-S3-02 suma salarios prorrateados y horas, y aplica las cargas", () => {
    const result = calculatePayroll(
      "2026-12",
      [
        fijo({ id: "a", monthlySalary: "2400.00" }),
        fijo({ id: "b", monthlySalary: "2400.00" }),
        porHora({ id: "c", hours: "160", hourlyRate: "5.00" }),
        porHora({ id: "d", hours: "0" }),
      ],
      RATES,
    );
    // 2400 + 2400 + 800 = 5600 (el que no trabajó y está activo entra con 0)
    expect(serializeMoney(result.subtotal)).toBe("5600.00");
    expect(serializeMoney(result.contributions.total)).toBe("943.60");
    expect(serializeMoney(result.total)).toBe("6543.60");
    expect(result.daysInMonth).toBe(31);
    expect(result.lines.map((l) => l.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("deja fuera a quien no tuvo días en nómina ni horas ese mes", () => {
    const result = calculatePayroll(
      "2026-12",
      [fijo({ id: "a" }), fijo({ id: "salio", terminatedAt: "2026-06-30" })],
      RATES,
    );
    expect(result.lines.map((l) => l.id)).toEqual(["a"]);
  });

  it("incluye a quien salió pero registró horas en el mes", () => {
    const result = calculatePayroll(
      "2026-12",
      [porHora({ id: "h", terminatedAt: "2026-06-30", hours: "5" })],
      RATES,
    );
    expect(serializeMoney(result.subtotal)).toBe("16.25");
  });

  it("sin empleados la planilla es 0", () => {
    const result = calculatePayroll("2026-12", [], RATES);
    expect(serializeMoney(result.total)).toBe("0.00");
  });

  it("rechaza un mes inválido", () => {
    expect(() => calculatePayroll("2026-13", [], RATES)).toThrow(RangeError);
  });
});
