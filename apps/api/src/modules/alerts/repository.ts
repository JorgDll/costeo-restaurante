import type { AlertStatus, AlertType } from "@costeo/shared";
import type { PrismaClient } from "../../../generated/prisma/client";

/** Alerta con los decimales como string (BR-02). */
export interface AlertRecord {
  id: string;
  type: AlertType;
  status: AlertStatus;
  /** Ingrediente de una alerta `STOCK_BAJO`; `null` en las de margen. */
  ingredientId: string | null;
  /** Plato de una alerta `MARGEN_BAJO`; `null` en las de stock. */
  dishId: string | null;
  /** Nombre del plato o del ingrediente al que apunta. */
  targetName: string;
  message: string;
  observedValue: string;
  threshold: string;
  triggeredAt: Date;
  resolvedAt: Date | null;
  emailSent: boolean;
}

/** Datos de una alerta nueva; nace `ACTIVA` y sin correo enviado. */
export interface NewAlert {
  type: AlertType;
  /** Plato (`MARGEN_BAJO`) o ingrediente (`STOCK_BAJO`). */
  targetId: string;
  message: string;
  observedValue: string;
  threshold: string;
  triggeredAt: Date;
}

export interface AlertListFilter {
  status?: AlertStatus;
  /** Tipos que el rol puede ver (BR-42); vacío = ninguno. */
  types: readonly AlertType[];
  skip: number;
  take: number;
}

/**
 * Acceso a datos de alertas. Una sola alerta `ACTIVA` por objeto y tipo
 * (BR-24): el repositorio lo garantiza con el índice único parcial de la BD y
 * `createActive` devuelve `null` si otra solicitud se adelantó.
 */
export interface AlertRepository {
  findActive(type: AlertType, targetId: string): Promise<AlertRecord | null>;
  /**
   * Crea la alerta activa. Devuelve `null` si ya existía una activa del mismo
   * objeto y tipo (violación del índice único parcial, BR-24).
   */
  createActive(data: NewAlert): Promise<AlertRecord | null>;
  /** Actualiza el valor observado de una alerta que sigue activa (sin correo). */
  refresh(id: string, data: { message: string; observedValue: string }): Promise<void>;
  /** Resuelve la alerta; `null` si ya no estaba activa (otra solicitud la resolvió). */
  resolve(id: string, resolvedAt: Date): Promise<AlertRecord | null>;
  markEmailSent(id: string): Promise<void>;
  /** Todas las alertas activas de un tipo (una lectura para evaluar varios objetos, sin N+1). */
  listActive(type: AlertType): Promise<AlertRecord[]>;
  /** Más recientes primero. */
  list(filter: AlertListFilter): Promise<{ items: AlertRecord[]; total: number }>;
  countActive(types: readonly AlertType[]): Promise<number>;
}

type AlertRow = {
  id: string;
  type: AlertType;
  status: AlertStatus;
  ingredientId: string | null;
  dishId: string | null;
  message: string;
  observedValue: { toString(): string };
  threshold: { toString(): string };
  triggeredAt: Date;
  resolvedAt: Date | null;
  emailSent: boolean;
  ingredient: { name: string } | null;
  dish: { name: string } | null;
};

const withTarget = {
  include: {
    ingredient: { select: { name: true } },
    dish: { select: { name: true } },
  },
} as const;

function toRecord(row: AlertRow): AlertRecord {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    ingredientId: row.ingredientId,
    dishId: row.dishId,
    targetName: row.dish?.name ?? row.ingredient?.name ?? "",
    message: row.message,
    observedValue: row.observedValue.toString(),
    threshold: row.threshold.toString(),
    triggeredAt: row.triggeredAt,
    resolvedAt: row.resolvedAt,
    emailSent: row.emailSent,
  };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

function targetWhere(type: AlertType, targetId: string) {
  return type === "MARGEN_BAJO" ? { dishId: targetId } : { ingredientId: targetId };
}

/** Implementación sobre Prisma (PostgreSQL). */
export function createPrismaAlertRepository(getClient: () => PrismaClient): AlertRepository {
  return {
    async findActive(type, targetId) {
      const row = await getClient().alert.findFirst({
        where: { type, status: "ACTIVA", ...targetWhere(type, targetId) },
        ...withTarget,
      });
      return row === null ? null : toRecord(row);
    },
    async createActive(data) {
      try {
        const row = await getClient().alert.create({
          data: {
            type: data.type,
            status: "ACTIVA",
            ...targetWhere(data.type, data.targetId),
            message: data.message,
            observedValue: data.observedValue,
            threshold: data.threshold,
            triggeredAt: data.triggeredAt,
          },
          ...withTarget,
        });
        return toRecord(row);
      } catch (error) {
        // BR-24: el índice único parcial rechazó una segunda alerta activa.
        if (errorCode(error) === "P2002") return null;
        throw error;
      }
    },
    async refresh(id, data) {
      await getClient().alert.updateMany({
        where: { id, status: "ACTIVA" },
        data: { message: data.message, observedValue: data.observedValue },
      });
    },
    async resolve(id, resolvedAt) {
      const client = getClient();
      // `updateMany` con el estado en el filtro: solo una solicitud gana la resolución.
      const { count } = await client.alert.updateMany({
        where: { id, status: "ACTIVA" },
        data: { status: "RESUELTA", resolvedAt },
      });
      if (count === 0) return null;
      const row = await client.alert.findUniqueOrThrow({ where: { id }, ...withTarget });
      return toRecord(row);
    },
    async listActive(type) {
      const rows = await getClient().alert.findMany({
        where: { type, status: "ACTIVA" },
        ...withTarget,
      });
      return rows.map(toRecord);
    },
    async markEmailSent(id) {
      await getClient().alert.update({ where: { id }, data: { emailSent: true } });
    },
    async list({ status, types, skip, take }) {
      const client = getClient();
      const where = { type: { in: [...types] }, ...(status === undefined ? {} : { status }) };
      const [rows, total] = await Promise.all([
        client.alert.findMany({
          where,
          orderBy: [{ triggeredAt: "desc" }, { id: "asc" }],
          skip,
          take,
          ...withTarget,
        }),
        client.alert.count({ where }),
      ]);
      return { items: rows.map(toRecord), total };
    },
    countActive(types) {
      return getClient().alert.count({ where: { status: "ACTIVA", type: { in: [...types] } } });
    },
  };
}
