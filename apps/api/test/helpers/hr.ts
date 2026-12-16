import type { Express } from "express";
import request from "supertest";

export type Auth = { Authorization: string };

/** Reloj fijo de las pruebas de S3: 2026-12-16, mediodía en Panamá (17:00 UTC). */
export const FIXED_NOW = new Date("2026-12-16T17:00:00.000Z");
export const fixedClock = () => FIXED_NOW;

export interface EmployeeSeed {
  fullName?: string;
  position?: string;
  payType?: "FIJO" | "POR_HORA";
  monthlySalary?: string;
  hourlyRate?: string;
  hiredAt?: string;
  terminatedAt?: string;
}

/** Crea un empleado (por hora por defecto) y devuelve su respuesta. */
export function crearEmpleado(app: Express, auth: Auth, overrides: EmployeeSeed = {}) {
  const payType = overrides.payType ?? "POR_HORA";
  return request(app)
    .post("/api/v1/employees")
    .set(auth)
    .send({
      fullName: "Andrés Quintero (demo)",
      position: "Mesero",
      payType,
      ...(payType === "FIJO"
        ? { monthlySalary: overrides.monthlySalary ?? "900.00" }
        : { hourlyRate: overrides.hourlyRate ?? "3.25" }),
      hiredAt: "2025-09-01",
      ...overrides,
    });
}

export function registrarHoras(
  app: Express,
  auth: Auth,
  employeeId: string,
  workDate: string,
  hours: string,
) {
  return request(app)
    .post(`/api/v1/employees/${employeeId}/work-logs`)
    .set(auth)
    .send({ workDate, hours });
}
