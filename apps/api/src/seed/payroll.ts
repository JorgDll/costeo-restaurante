import type { PrismaClient } from "../../generated/prisma/client";
import type { DemoEmployee, DemoFixedExpense } from "./demo-data";

/**
 * Datos de personal y gastos fijos de la demo. Todavía no hay módulo de
 * empleados en la API, así que la semilla escribe por este puerto pequeño:
 * una implementación sobre Prisma y otra en memoria para las pruebas.
 * Cada método es idempotente (BR-46: la semilla se puede repetir).
 */
export interface DemoPayrollRepository {
  /** Crea el empleado si no existe uno con ese nombre; devuelve su id. */
  ensureEmployee(data: DemoEmployee): Promise<{ id: string; created: boolean }>;
  /** Una jornada por empleado y día (BR-27): repetirla no duplica. */
  ensureWorkLog(employeeId: string, workDate: string, hours: string): Promise<{ created: boolean }>;
  /** Crea el gasto fijo si no existe uno con esa descripción. */
  ensureFixedExpense(data: DemoFixedExpense): Promise<{ created: boolean }>;
}

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

export function createPrismaDemoPayrollRepository(
  getClient: () => PrismaClient,
): DemoPayrollRepository {
  return {
    async ensureEmployee(data) {
      const client = getClient();
      const found = await client.employee.findFirst({ where: { fullName: data.fullName } });
      if (found) return { id: found.id, created: false };
      const created = await client.employee.create({
        data: {
          fullName: data.fullName,
          position: data.position,
          payType: data.payType,
          monthlySalary: data.monthlySalary ?? null,
          hourlyRate: data.hourlyRate ?? null,
          hiredAt: toDate(data.hiredAt),
        },
      });
      return { id: created.id, created: true };
    },
    async ensureWorkLog(employeeId, workDate, hours) {
      const client = getClient();
      const key = { employeeId_workDate: { employeeId, workDate: toDate(workDate) } };
      if (await client.workLog.findUnique({ where: key })) return { created: false };
      await client.workLog.create({ data: { employeeId, workDate: toDate(workDate), hours } });
      return { created: true };
    },
    async ensureFixedExpense(data) {
      const client = getClient();
      const found = await client.fixedExpense.findFirst({
        where: { description: data.description },
      });
      if (found) return { created: false };
      await client.fixedExpense.create({
        data: {
          category: data.category,
          description: data.description,
          amount: data.amount,
          periodicity: data.periodicity,
          startsOn: toDate(data.startsOn),
        },
      });
      return { created: true };
    },
  };
}
