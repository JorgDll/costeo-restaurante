import type { LossReason, ManualLossReason, OrderDto, OrderLineStatus } from "@costeo/shared";

/** Estado de la línea en palabras de sala y cocina (BR-21a, DESIGN.md §4 flujo 5). */
export const LINE_STATUS_LABEL: Record<OrderLineStatus, string> = {
  TOMADA: "Tomada",
  EN_COCINA: "En cocina",
  FACTURADA: "Facturada",
  CANCELADA: "Cancelada",
  PERDIDA: "Pérdida",
};

/** Color del chip; el texto siempre acompaña (el estado nunca depende solo del color). */
export const LINE_STATUS_TONE: Record<OrderLineStatus, "ok" | "warn" | "bad" | "info" | "neutral"> =
  {
    TOMADA: "info",
    EN_COCINA: "warn",
    FACTURADA: "ok",
    CANCELADA: "neutral",
    PERDIDA: "bad",
  };

export const LOSS_REASON_LABEL: Record<LossReason, string> = {
  CLIENTE_SE_FUE: "El cliente se fue",
  CAMBIO_DE_PLATO: "Cambió de plato",
  NO_PAGO: "No pagó",
  DEVOLUCION: "Lo devolvió",
  FACTURA_ANULADA: "Factura anulada",
  OTRO: "Otro motivo",
};

export const MANUAL_LOSS_OPTIONS: { value: ManualLossReason; label: string }[] = [
  { value: "CLIENTE_SE_FUE", label: LOSS_REASON_LABEL.CLIENTE_SE_FUE },
  { value: "CAMBIO_DE_PLATO", label: LOSS_REASON_LABEL.CAMBIO_DE_PLATO },
  { value: "DEVOLUCION", label: LOSS_REASON_LABEL.DEVOLUCION },
  { value: "NO_PAGO", label: LOSS_REASON_LABEL.NO_PAGO },
  { value: "OTRO", label: LOSS_REASON_LABEL.OTRO },
];

const timeFormatter = new Intl.DateTimeFormat("es-PA", {
  hour: "numeric",
  minute: "2-digit",
  // Hora de Panamá fija (UTC-5): igual en toda pantalla y prueba.
  timeZone: "America/Panama",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-PA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Panama",
});

/** Instante ISO → "2:01 p. m." */
export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

/** Instante ISO → "8 dic 2026, 2:01 p. m." */
export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

/** "2 tomadas · 1 en cocina": lo pendiente de una orden, en una frase. */
export function summarizeLines(order: OrderDto): string {
  const counts = new Map<OrderLineStatus, number>();
  for (const line of order.lines) counts.set(line.status, (counts.get(line.status) ?? 0) + 1);
  const parts: string[] = [];
  const plural: Record<OrderLineStatus, [string, string]> = {
    TOMADA: ["tomada", "tomadas"],
    EN_COCINA: ["en cocina", "en cocina"],
    FACTURADA: ["facturada", "facturadas"],
    CANCELADA: ["cancelada", "canceladas"],
    PERDIDA: ["pérdida", "pérdidas"],
  };
  for (const status of Object.keys(plural) as OrderLineStatus[]) {
    const n = counts.get(status);
    if (n) parts.push(`${n} ${plural[status][n === 1 ? 0 : 1]}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Sin platos";
}

/**
 * Frase para el aviso tras pasar a cocina con las alertas de stock que se
 * activaron (BR-23), p. ej. "Cebolla quedó bajo el mínimo". La API manda
 * `AlertDto`; se lee con cuidado porque el contrato lo declara `unknown[]`.
 */
export function describeTriggeredAlerts(alerts: readonly unknown[]): string | null {
  const names = alerts.flatMap((alert) => {
    if (typeof alert !== "object" || alert === null) return [];
    const name = (alert as { targetName?: unknown }).targetName;
    return typeof name === "string" && name !== "" ? [name] : [];
  });
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} quedó bajo el mínimo.`;
  const last = names[names.length - 1];
  return `${names.slice(0, -1).join(", ")} y ${last} quedaron bajo el mínimo.`;
}

export function pendingKitchen(order: OrderDto): number {
  return order.lines.filter((l) => l.status === "TOMADA").length;
}

export function inKitchen(order: OrderDto): number {
  return order.lines.filter((l) => l.status === "EN_COCINA").length;
}
