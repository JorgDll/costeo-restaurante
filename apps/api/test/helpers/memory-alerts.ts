import { randomUUID } from "node:crypto";
import type { AlertType } from "@costeo/shared";
import type { AlertEmail, AlertNotifier } from "../../src/modules/alerts/notifier";
import type { AlertRecord, AlertRepository, NewAlert } from "../../src/modules/alerts/repository";

/**
 * Repositorio de alertas en memoria. Imita el índice único parcial de la BD:
 * `createActive` devuelve `null` si ya hay una activa del mismo objeto y tipo
 * (BR-24). `targetName` resuelve el nombre del plato o ingrediente.
 */
export function createMemoryAlertRepository(
  targetName: (type: AlertType, targetId: string) => string | Promise<string> = (_type, id) => id,
): AlertRepository & { all(): AlertRecord[]; creationAttempts(): number; clear(): void } {
  const rows = new Map<string, AlertRecord>();
  let attempts = 0;
  const same = (row: AlertRecord, type: AlertType, targetId: string) =>
    row.type === type && (row.dishId === targetId || row.ingredientId === targetId);
  return {
    all: () => [...rows.values()],
    clear: () => rows.clear(),
    creationAttempts: () => attempts,
    async findActive(type, targetId) {
      return (
        [...rows.values()].find((row) => row.status === "ACTIVA" && same(row, type, targetId)) ??
        null
      );
    },
    async createActive(data: NewAlert) {
      attempts += 1;
      // El nombre se resuelve antes: comprobar y guardar es síncrono, como el índice único.
      const name = await targetName(data.type, data.targetId);
      const duplicate = [...rows.values()].some(
        (row) => row.status === "ACTIVA" && same(row, data.type, data.targetId),
      );
      if (duplicate) return null;
      const record: AlertRecord = {
        id: randomUUID(),
        type: data.type,
        status: "ACTIVA",
        dishId: data.type === "MARGEN_BAJO" ? data.targetId : null,
        ingredientId: data.type === "STOCK_BAJO" ? data.targetId : null,
        targetName: name,
        message: data.message,
        observedValue: data.observedValue,
        threshold: data.threshold,
        triggeredAt: data.triggeredAt,
        resolvedAt: null,
        emailSent: false,
      };
      rows.set(record.id, record);
      return { ...record };
    },
    async refresh(id, data) {
      const row = rows.get(id);
      if (row?.status === "ACTIVA") {
        row.message = data.message;
        row.observedValue = data.observedValue;
      }
    },
    async resolve(id, resolvedAt) {
      const row = rows.get(id);
      if (row === undefined || row.status !== "ACTIVA") return null;
      row.status = "RESUELTA";
      row.resolvedAt = resolvedAt;
      return { ...row };
    },
    async listActive(type) {
      return [...rows.values()]
        .filter((row) => row.type === type && row.status === "ACTIVA")
        .map((row) => ({ ...row }));
    },
    async markEmailSent(id) {
      const row = rows.get(id);
      if (row !== undefined) row.emailSent = true;
    },
    async list({ status, types, skip, take }) {
      const items = [...rows.values()]
        .filter(
          (row) => types.includes(row.type) && (status === undefined || row.status === status),
        )
        .sort((a, b) => b.triggeredAt.getTime() - a.triggeredAt.getTime());
      return {
        items: items.slice(skip, skip + take).map((row) => ({ ...row })),
        total: items.length,
      };
    },
    async countActive(types) {
      return [...rows.values()].filter((row) => row.status === "ACTIVA" && types.includes(row.type))
        .length;
    },
  };
}

/** Notificador de pruebas: guarda los correos "enviados" o falla a pedido (SMTP caído). */
export function createRecordingNotifier(): AlertNotifier & {
  sent: AlertEmail[];
  attempts: number;
  failWith: Error | null;
  reset(): void;
} {
  const notifier = {
    sent: [] as AlertEmail[],
    attempts: 0,
    failWith: null as Error | null,
    reset() {
      notifier.sent.length = 0;
      notifier.attempts = 0;
    },
    async send(message: AlertEmail) {
      notifier.attempts += 1;
      if (notifier.failWith !== null) throw notifier.failWith;
      notifier.sent.push(message);
    },
  };
  return notifier;
}
