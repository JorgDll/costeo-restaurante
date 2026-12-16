import { randomUUID } from "node:crypto";
import { Decimal } from "../../src/domain/costing/decimal";
import {
  type EmployeeCreateData,
  type EmployeeRecord,
  type EmployeeRepository,
  type EmployeeUpdateData,
  WorkLogDuplicateError,
  type WorkLogRecord,
} from "../../src/modules/employees/repository";
import type {
  FixedExpenseCreateData,
  FixedExpenseRecord,
  FixedExpenseRepository,
  FixedExpenseUpdateData,
} from "../../src/modules/fixed-expenses/repository";

/**
 * Repositorios en memoria de RRHH y gastos fijos (S3): las pruebas de
 * integración corren sin PostgreSQL inyectándolos en `createApp`.
 */

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function definedOnly<T extends object>(data: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

export function createMemoryEmployeeRepository(
  options: { now?: () => Date } = {},
): EmployeeRepository & { all(): EmployeeRecord[]; allWorkLogs(): WorkLogRecord[] } {
  const employees = new Map<string, EmployeeRecord>();
  const logs = new Map<string, WorkLogRecord>();
  const now = options.now ?? (() => new Date());
  const day = (date: Date) => date.getTime();

  return {
    all: () => [...employees.values()],
    allWorkLogs: () => [...logs.values()],
    async list() {
      return [...employees.values()].sort((a, b) => byText(a.fullName, b.fullName));
    },
    async findById(id) {
      return employees.get(id) ?? null;
    },
    async create(data: EmployeeCreateData) {
      const timestamp = now();
      const record: EmployeeRecord = {
        id: randomUUID(),
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...data,
      };
      employees.set(record.id, record);
      return record;
    },
    async update(id, data: EmployeeUpdateData) {
      const current = employees.get(id);
      if (!current) return null;
      const updated = { ...current, ...definedOnly(data), updatedAt: now() } as EmployeeRecord;
      employees.set(id, updated);
      return updated;
    },
    async listWorkLogs(employeeId, from, to) {
      return [...logs.values()]
        .filter(
          (log) =>
            log.employeeId === employeeId &&
            day(log.workDate) >= day(from) &&
            day(log.workDate) <= day(to),
        )
        .sort((a, b) => day(a.workDate) - day(b.workDate));
    },
    async findWorkLog(id) {
      return logs.get(id) ?? null;
    },
    async createWorkLog(data) {
      // UNIQUE (employee_id, work_date) (BR-27).
      const duplicated = [...logs.values()].some(
        (log) => log.employeeId === data.employeeId && day(log.workDate) === day(data.workDate),
      );
      if (duplicated) throw new WorkLogDuplicateError();
      const record: WorkLogRecord = {
        id: randomUUID(),
        createdAt: now(),
        employeeId: data.employeeId,
        workDate: data.workDate,
        // La columna es numeric(12,3): se guarda con 3 decimales.
        hours: new Decimal(data.hours).toFixed(3),
      };
      logs.set(record.id, record);
      return record;
    },
    async deleteWorkLog(id) {
      return logs.delete(id);
    },
    async workLogSpan(employeeId) {
      const days = [...logs.values()]
        .filter((log) => log.employeeId === employeeId)
        .map((log) => log.workDate)
        .sort((a, b) => day(a) - day(b));
      const first = days[0];
      const last = days.at(-1);
      return first === undefined || last === undefined ? null : { first, last };
    },
    async hoursByEmployee(from, to) {
      const sums = new Map<string, Decimal>();
      for (const log of logs.values()) {
        if (day(log.workDate) < day(from) || day(log.workDate) > day(to)) continue;
        sums.set(log.employeeId, (sums.get(log.employeeId) ?? new Decimal(0)).plus(log.hours));
      }
      return new Map([...sums].map(([id, total]) => [id, total.toFixed(3)]));
    },
  };
}

export function createMemoryFixedExpenseRepository(
  options: { now?: () => Date } = {},
): FixedExpenseRepository & { all(): FixedExpenseRecord[] } {
  const rows = new Map<string, FixedExpenseRecord>();
  const now = options.now ?? (() => new Date());
  return {
    all: () => [...rows.values()],
    async list() {
      return [...rows.values()].sort(
        (a, b) => byText(a.category, b.category) || byText(a.description, b.description),
      );
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async create(data: FixedExpenseCreateData) {
      const timestamp = now();
      const record: FixedExpenseRecord = {
        id: randomUUID(),
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...data,
      };
      rows.set(record.id, record);
      return record;
    },
    async update(id, data: FixedExpenseUpdateData) {
      const current = rows.get(id);
      if (!current) return null;
      const updated = { ...current, ...definedOnly(data), updatedAt: now() } as FixedExpenseRecord;
      rows.set(id, updated);
      return updated;
    },
  };
}
