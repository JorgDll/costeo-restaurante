import { Decimal, type DecimalInput, toDecimal } from "../costing/decimal";
import { activeDaysInMonth, daysInMonth, monthStart } from "./calendar";

/**
 * Costo de personal del mes (BR-26, BR-28, BR-29). Funciones puras con decimal
 * exacto (BR-02): el redondeo ocurre solo al serializar.
 */

export type PayType = "FIJO" | "POR_HORA";

export interface PayrollEmployeeInput {
  id: string;
  payType: PayType;
  /** Obligatorio si es FIJO (BR-26). */
  monthlySalary: string | null;
  /** Obligatoria si es POR_HORA (BR-26). */
  hourlyRate: string | null;
  /** Fecha de ingreso, "AAAA-MM-DD". */
  hiredAt: string;
  /** Fecha de salida, "AAAA-MM-DD"; la cuenta como día activo. */
  terminatedAt: string | null;
  /** Desactivado y sin fecha de salida: ya no cuenta su salario fijo. */
  active: boolean;
  /** Horas registradas en el mes. */
  hours: DecimalInput;
}

export interface PayrollRates {
  /** Porcentajes de `settings` (BR-29), p. ej. "13.25". */
  cssPct: DecimalInput;
  eduInsurancePct: DecimalInput;
  occupationalRiskPct: DecimalInput;
}

export interface PayrollLine {
  id: string;
  payType: PayType;
  activeDays: number;
  hours: Decimal;
  cost: Decimal;
}

export interface PayrollContribution {
  pct: Decimal;
  amount: Decimal;
}

export interface Contributions {
  css: PayrollContribution;
  eduInsurance: PayrollContribution;
  occupationalRisk: PayrollContribution;
  total: Decimal;
}

export interface PayrollResult {
  month: string;
  daysInMonth: number;
  lines: PayrollLine[];
  /** Σ de la planilla del mes antes de cargas (BR-28). */
  subtotal: Decimal;
  contributions: Contributions;
  /** Planilla + cargas (BR-29). */
  total: Decimal;
}

/**
 * Días del mes en que el empleado está en nómina. Un empleado desactivado sin
 * fecha de salida no suma ningún día: no se le sigue cargando el salario.
 */
export function employeeActiveDays(employee: PayrollEmployeeInput, month: string): number {
  if (!employee.active && employee.terminatedAt === null) return 0;
  return activeDaysInMonth(month, employee.hiredAt, employee.terminatedAt);
}

/**
 * Salario fijo prorrateado (BR-28): salario × días activos ÷ días del mes.
 * Un mes completo paga el salario íntegro.
 */
export function proratedSalary(monthlySalary: DecimalInput, activeDays: number, month: string) {
  return toDecimal(monthlySalary).times(activeDays).dividedBy(daysInMonth(month));
}

/** Empleado por hora (BR-26): horas del mes × tarifa. */
export function hourlyPay(hours: DecimalInput, hourlyRate: DecimalInput) {
  return toDecimal(hours).times(toDecimal(hourlyRate));
}

/** Costo del empleado en el mes, sin cargas (BR-28). */
export function employeePayrollCost(employee: PayrollEmployeeInput, month: string): PayrollLine {
  const activeDays = employeeActiveDays(employee, month);
  const hours = toDecimal(employee.hours);
  let cost: Decimal;
  if (employee.payType === "FIJO") {
    if (employee.monthlySalary === null) {
      throw new Error(`El empleado ${employee.id} es de salario fijo y no tiene salario (BR-26)`);
    }
    cost = proratedSalary(employee.monthlySalary, activeDays, month);
  } else {
    if (employee.hourlyRate === null) {
      throw new Error(`El empleado ${employee.id} es por hora y no tiene tarifa (BR-26)`);
    }
    cost = hourlyPay(hours, employee.hourlyRate);
  }
  return { id: employee.id, payType: employee.payType, activeDays, hours, cost };
}

/** Cargas patronales sobre la planilla del mes (BR-29), cada una con su porcentaje. */
export function employerContributions(payroll: DecimalInput, rates: PayrollRates): Contributions {
  const base = toDecimal(payroll);
  const on = (pct: DecimalInput): PayrollContribution => {
    const rate = toDecimal(pct);
    return { pct: rate, amount: base.times(rate).dividedBy(100) };
  };
  const css = on(rates.cssPct);
  const eduInsurance = on(rates.eduInsurancePct);
  const occupationalRisk = on(rates.occupationalRiskPct);
  return {
    css,
    eduInsurance,
    occupationalRisk,
    total: css.amount.plus(eduInsurance.amount).plus(occupationalRisk.amount),
  };
}

/**
 * Costo de personal del mes (BR-28, BR-29). Entran solo los empleados con
 * algún día en nómina o con horas registradas ese mes.
 */
export function calculatePayroll(
  month: string,
  employees: readonly PayrollEmployeeInput[],
  rates: PayrollRates,
): PayrollResult {
  monthStart(month);
  const lines = employees
    .map((employee) => employeePayrollCost(employee, month))
    .filter((line) => line.activeDays > 0 || line.hours.greaterThan(0));
  const subtotal = lines.reduce((sum, line) => sum.plus(line.cost), new Decimal(0));
  const contributions = employerContributions(subtotal, rates);
  return {
    month,
    daysInMonth: daysInMonth(month),
    lines,
    subtotal,
    contributions,
    total: subtotal.plus(contributions.total),
  };
}
