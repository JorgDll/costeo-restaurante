import type { PayType } from "@costeo/shared";
import type { PrismaClient } from "../../../generated/prisma/client";

/**
 * Filas tal como las guarda la BD, con los decimales como string (BR-02) y las
 * fechas de calendario como `Date` en UTC (columnas `@db.Date`).
 */
export interface EmployeeRecord {
  id: string;
  fullName: string;
  position: string;
  payType: PayType;
  monthlySalary: string | null;
  hourlyRate: string | null;
  hiredAt: Date;
  terminatedAt: Date | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkLogRecord {
  id: string;
  employeeId: string;
  workDate: Date;
  hours: string;
  createdAt: Date;
}

export interface EmployeeCreateData {
  fullName: string;
  position: string;
  payType: PayType;
  monthlySalary: string | null;
  hourlyRate: string | null;
  hiredAt: Date;
  terminatedAt: Date | null;
}

export type EmployeeUpdateData = Partial<Omit<EmployeeCreateData, "payType"> & { active: boolean }>;

/** El empleado ya tiene una jornada ese día (`UNIQUE (employee_id, work_date)`, BR-27). */
export class WorkLogDuplicateError extends Error {
  constructor() {
    super("Ya hay una jornada registrada ese día.");
    this.name = "WorkLogDuplicateError";
  }
}

/**
 * Acceso a datos de empleados y jornadas. Los servicios dependen de esta
 * interfaz, no de Prisma: las pruebas inyectan una en memoria (docs/TESTS.md).
 */
export interface EmployeeRepository {
  /** Todos los empleados por nombre: un restaurante tiene decenas, no miles. */
  list(): Promise<EmployeeRecord[]>;
  findById(id: string): Promise<EmployeeRecord | null>;
  create(data: EmployeeCreateData): Promise<EmployeeRecord>;
  /** `null` si no existe. */
  update(id: string, data: EmployeeUpdateData): Promise<EmployeeRecord | null>;
  /** Jornadas del empleado entre dos días, ambos incluidos, por fecha. */
  listWorkLogs(employeeId: string, from: Date, to: Date): Promise<WorkLogRecord[]>;
  findWorkLog(id: string): Promise<WorkLogRecord | null>;
  /** @throws WorkLogDuplicateError si ya hay una jornada ese día. */
  createWorkLog(data: {
    employeeId: string;
    workDate: Date;
    hours: string;
  }): Promise<WorkLogRecord>;
  /** Borrado de una jornada equivocada. `false` si no existe. */
  deleteWorkLog(id: string): Promise<boolean>;
  /** Primera y última jornada del empleado; `null` si no tiene ninguna (BR-27). */
  workLogSpan(employeeId: string): Promise<{ first: Date; last: Date } | null>;
  /** Σ horas por empleado entre dos días, ambos incluidos. Quien no trabajó no aparece. */
  hoursByEmployee(from: Date, to: Date): Promise<Map<string, string>>;
}

type EmployeeRow = {
  id: string;
  fullName: string;
  position: string;
  payType: PayType;
  monthlySalary: { toFixed(digits: number): string } | null;
  hourlyRate: { toFixed(digits: number): string } | null;
  hiredAt: Date;
  terminatedAt: Date | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type WorkLogRow = {
  id: string;
  employeeId: string;
  workDate: Date;
  hours: { toFixed(digits: number): string };
  createdAt: Date;
};

function toEmployeeRecord(row: EmployeeRow): EmployeeRecord {
  return {
    id: row.id,
    fullName: row.fullName,
    position: row.position,
    payType: row.payType,
    monthlySalary: row.monthlySalary === null ? null : row.monthlySalary.toFixed(2),
    hourlyRate: row.hourlyRate === null ? null : row.hourlyRate.toFixed(2),
    hiredAt: row.hiredAt,
    terminatedAt: row.terminatedAt,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toWorkLogRecord(row: WorkLogRow): WorkLogRecord {
  return {
    id: row.id,
    employeeId: row.employeeId,
    workDate: row.workDate,
    hours: row.hours.toFixed(3),
    createdAt: row.createdAt,
  };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

/** Implementación sobre Prisma; el cliente se obtiene al primer uso. */
export function createPrismaEmployeeRepository(getClient: () => PrismaClient): EmployeeRepository {
  return {
    async list() {
      const rows = await getClient().employee.findMany({
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
      });
      return rows.map(toEmployeeRecord);
    },
    async findById(id) {
      const row = await getClient().employee.findUnique({ where: { id } });
      return row === null ? null : toEmployeeRecord(row);
    },
    async create(data) {
      return toEmployeeRecord(await getClient().employee.create({ data }));
    },
    async update(id, data) {
      try {
        return toEmployeeRecord(await getClient().employee.update({ where: { id }, data }));
      } catch (error) {
        if (errorCode(error) === "P2025") return null;
        throw error;
      }
    },
    async listWorkLogs(employeeId, from, to) {
      const rows = await getClient().workLog.findMany({
        where: { employeeId, workDate: { gte: from, lte: to } },
        orderBy: { workDate: "asc" },
      });
      return rows.map(toWorkLogRecord);
    },
    async findWorkLog(id) {
      const row = await getClient().workLog.findUnique({ where: { id } });
      return row === null ? null : toWorkLogRecord(row);
    },
    async createWorkLog(data) {
      try {
        return toWorkLogRecord(await getClient().workLog.create({ data }));
      } catch (error) {
        if (errorCode(error) === "P2002") throw new WorkLogDuplicateError();
        throw error;
      }
    },
    async deleteWorkLog(id) {
      try {
        await getClient().workLog.delete({ where: { id } });
        return true;
      } catch (error) {
        if (errorCode(error) === "P2025") return false;
        throw error;
      }
    },
    async workLogSpan(employeeId) {
      const result = await getClient().workLog.aggregate({
        where: { employeeId },
        _min: { workDate: true },
        _max: { workDate: true },
      });
      const first = result._min.workDate;
      const last = result._max.workDate;
      return first === null || last === null ? null : { first, last };
    },
    async hoursByEmployee(from, to) {
      const groups = await getClient().workLog.groupBy({
        by: ["employeeId"],
        where: { workDate: { gte: from, lte: to } },
        _sum: { hours: true },
      });
      const sums = new Map<string, string>();
      for (const group of groups) {
        if (group._sum.hours !== null) sums.set(group.employeeId, group._sum.hours.toFixed(3));
      }
      return sums;
    },
  };
}
