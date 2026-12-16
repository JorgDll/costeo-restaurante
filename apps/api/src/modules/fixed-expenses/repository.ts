import type { ExpenseCategory, Periodicity } from "@costeo/shared";
import type { PrismaClient } from "../../../generated/prisma/client";

/** Fila de `fixed_expenses` con el monto como string (BR-02) y fechas de calendario en UTC. */
export interface FixedExpenseRecord {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
  periodicity: Periodicity;
  startsOn: Date;
  endsOn: Date | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface FixedExpenseCreateData {
  category: ExpenseCategory;
  description: string;
  amount: string;
  periodicity: Periodicity;
  startsOn: Date;
  endsOn: Date | null;
}

export type FixedExpenseUpdateData = Partial<FixedExpenseCreateData & { active: boolean }>;

/** Acceso a datos de gastos fijos; los servicios dependen de esta interfaz, no de Prisma. */
export interface FixedExpenseRepository {
  /** Todos los gastos por categoría y descripción: son pocos. */
  list(): Promise<FixedExpenseRecord[]>;
  findById(id: string): Promise<FixedExpenseRecord | null>;
  create(data: FixedExpenseCreateData): Promise<FixedExpenseRecord>;
  /** `null` si no existe. */
  update(id: string, data: FixedExpenseUpdateData): Promise<FixedExpenseRecord | null>;
}

type FixedExpenseRow = {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: { toFixed(digits: number): string };
  periodicity: Periodicity;
  startsOn: Date;
  endsOn: Date | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toRecord(row: FixedExpenseRow): FixedExpenseRecord {
  return { ...row, amount: row.amount.toFixed(2) };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

export function createPrismaFixedExpenseRepository(
  getClient: () => PrismaClient,
): FixedExpenseRepository {
  return {
    async list() {
      const rows = await getClient().fixedExpense.findMany({
        orderBy: [{ category: "asc" }, { description: "asc" }, { id: "asc" }],
      });
      return rows.map(toRecord);
    },
    async findById(id) {
      const row = await getClient().fixedExpense.findUnique({ where: { id } });
      return row === null ? null : toRecord(row);
    },
    async create(data) {
      return toRecord(await getClient().fixedExpense.create({ data }));
    },
    async update(id, data) {
      try {
        return toRecord(await getClient().fixedExpense.update({ where: { id }, data }));
      } catch (error) {
        if (errorCode(error) === "P2025") return null;
        throw error;
      }
    },
  };
}
