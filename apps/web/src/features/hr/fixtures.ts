import type { EmployeeDto, PayrollDto, WorkLogDto } from "@costeo/shared";

/** Datos ficticios para las pruebas de RRHH (BR-46). */

export function employee(overrides: Partial<EmployeeDto> = {}): EmployeeDto {
  return {
    id: "e1111111-1111-4111-8111-111111111111",
    fullName: "Marcela Ortega (demo)",
    position: "Jefa de cocina",
    payType: "FIJO",
    monthlySalary: "900.00",
    hourlyRate: null,
    hiredAt: "2025-03-01",
    terminatedAt: null,
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

export const marcela = employee();
export const andres = employee({
  id: "e2222222-2222-4222-8222-222222222222",
  fullName: "Andrés Quintero (demo)",
  position: "Mesero",
  payType: "POR_HORA",
  monthlySalary: null,
  hourlyRate: "3.25",
  hiredAt: "2025-09-01",
});
export const tomas = employee({
  id: "e3333333-3333-4333-8333-333333333333",
  fullName: "Tomás Villalba (demo)",
  position: "Auxiliar de limpieza",
  payType: "POR_HORA",
  monthlySalary: null,
  hourlyRate: "2.75",
  hiredAt: "2026-01-10",
  terminatedAt: "2026-11-30",
  active: false,
});

export function workLog(overrides: Partial<WorkLogDto> = {}): WorkLogDto {
  return {
    id: "w1",
    employeeId: andres.id,
    workDate: "2026-12-08",
    hours: "8.000",
    ...overrides,
  };
}

export const payroll: PayrollDto = {
  month: "2026-12",
  daysInMonth: 31,
  employees: [
    {
      employeeId: marcela.id,
      fullName: marcela.fullName,
      position: "Jefa de cocina",
      payType: "FIJO",
      monthlySalary: "900.00",
      hourlyRate: null,
      activeDays: 31,
      hours: "0.000",
      cost: "900.00",
    },
    {
      employeeId: andres.id,
      fullName: andres.fullName,
      position: "Mesero",
      payType: "POR_HORA",
      monthlySalary: null,
      hourlyRate: "3.25",
      activeDays: 31,
      hours: "80.000",
      cost: "260.00",
    },
  ],
  subtotal: "1160.00",
  contributions: {
    css: { pct: "13.25", amount: "153.70" },
    eduInsurance: { pct: "1.50", amount: "17.40" },
    occupationalRisk: { pct: "2.10", amount: "24.36" },
    total: "195.46",
  },
  total: "1355.46",
};
