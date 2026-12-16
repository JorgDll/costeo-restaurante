import type { LossReason, OrderLineStatus, OrderStatus } from "@costeo/shared";

/**
 * Ciclo de una línea de orden (BR-21a). Funciones puras: el servicio las
 * aplica antes de escribir y el repositorio vuelve a comprobar el estado
 * dentro de la transacción (otra solicitud pudo cambiarlo entre medio).
 *
 *     TOMADA ──► EN_COCINA ──► FACTURADA
 *        │            │
 *        ▼            ▼
 *    CANCELADA     PERDIDA (con motivo; el inventario no vuelve)
 *
 * No hay otras transiciones: `FACTURADA`, `CANCELADA` y `PERDIDA` son finales
 * para la orden. La anulación de una factura (BR-37) es la única vía por la
 * que una línea `FACTURADA` pasa a `PERDIDA`, con el motivo `FACTURA_ANULADA`.
 */

/** Rechazo de una regla del ciclo de órdenes y facturas: la capa HTTP lo traduce a 422. */
export class OrderRuleError extends Error {
  constructor(
    readonly rule: "BR-21a" | "BR-34" | "BR-36" | "BR-37",
    message: string,
  ) {
    super(message);
    this.name = "OrderRuleError";
  }
}

const ALLOWED: Readonly<Record<OrderLineStatus, readonly OrderLineStatus[]>> = {
  TOMADA: ["EN_COCINA", "CANCELADA"],
  EN_COCINA: ["FACTURADA", "PERDIDA"],
  FACTURADA: [],
  CANCELADA: [],
  PERDIDA: [],
};

/** Estados en los que la línea ya no cambia dentro de su orden. */
export const FINAL_LINE_STATUSES: readonly OrderLineStatus[] = [
  "FACTURADA",
  "CANCELADA",
  "PERDIDA",
];

const LABEL: Readonly<Record<OrderLineStatus, string>> = {
  TOMADA: "tomada",
  EN_COCINA: "en cocina",
  FACTURADA: "facturada",
  CANCELADA: "cancelada",
  PERDIDA: "perdida",
};

/** Nombre legible del estado, para los mensajes de error. */
export function lineStatusLabel(status: OrderLineStatus): string {
  return LABEL[status];
}

/** ¿BR-21a permite pasar de `from` a `to`? */
export function canTransition(from: OrderLineStatus, to: OrderLineStatus): boolean {
  return ALLOWED[from].includes(to);
}

function transitionMessage(from: OrderLineStatus, to: OrderLineStatus): string {
  if (to === "CANCELADA") {
    return `Solo se cancela una línea tomada; esta está ${LABEL[from]}. Una vez en cocina, márcala como pérdida (BR-21a).`;
  }
  if (to === "PERDIDA") {
    return `Solo una línea en cocina puede marcarse como pérdida; esta está ${LABEL[from]} (BR-21a).`;
  }
  if (to === "EN_COCINA") {
    return `Solo una línea tomada pasa a cocina; esta está ${LABEL[from]} (BR-21a).`;
  }
  return `Solo una línea en cocina se factura; esta está ${LABEL[from]} (BR-21a).`;
}

/** @throws OrderRuleError (BR-21a) si la transición no existe. */
export function assertTransition(from: OrderLineStatus, to: OrderLineStatus): void {
  if (!canTransition(from, to)) throw new OrderRuleError("BR-21a", transitionMessage(from, to));
}

/**
 * Motivo de una pérdida (BR-21a): obligatorio. `FACTURA_ANULADA` lo pone solo
 * la anulación de la factura (BR-37), nunca una pérdida marcada a mano.
 */
export function assertManualLossReason(reason: LossReason | null | undefined): LossReason {
  if (reason === null || reason === undefined) {
    throw new OrderRuleError("BR-21a", "Una pérdida exige el motivo (BR-21a).");
  }
  if (reason === "FACTURA_ANULADA") {
    throw new OrderRuleError(
      "BR-21a",
      "El motivo FACTURA_ANULADA lo pone solo la anulación de una factura (BR-37).",
    );
  }
  return reason;
}

/**
 * Estado de la orden según sus líneas: se cierra cuando todas están
 * `FACTURADA`, `CANCELADA` o `PERDIDA` (DATABASE.md, `orders`). Una orden sin
 * líneas no existe (se crea con al menos una).
 */
export function orderStatusFor(lines: readonly { status: OrderLineStatus }[]): OrderStatus {
  return lines.length > 0 && lines.every((line) => FINAL_LINE_STATUSES.includes(line.status))
    ? "CERRADA"
    : "ABIERTA";
}

/**
 * Qué líneas se facturan (BR-34): todas las `EN_COCINA` de la orden. Una
 * orden tiene a lo sumo una factura emitida (índice único parcial), así que
 * no se factura mientras quede alguna `TOMADA`: hay que pasarla a cocina o
 * cancelarla antes, para que la orden se cierre con su única factura.
 *
 * @throws OrderRuleError (BR-34) si quedan líneas tomadas o no hay ninguna en cocina.
 */
export function selectInvoiceLines<T extends { status: OrderLineStatus }>(
  lines: readonly T[],
): T[] {
  if (lines.some((line) => line.status === "TOMADA")) {
    throw new OrderRuleError(
      "BR-34",
      "Hay líneas tomadas que no han pasado a cocina: envíalas a cocina o cancélalas antes de facturar (BR-34).",
    );
  }
  const billable = lines.filter((line) => line.status === "EN_COCINA");
  if (billable.length === 0) {
    throw new OrderRuleError("BR-34", "La orden no tiene líneas en cocina para facturar (BR-34).");
  }
  return billable;
}
