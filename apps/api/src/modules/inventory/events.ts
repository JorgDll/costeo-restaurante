import type { MovementType } from "@costeo/shared";

/**
 * Punto de extensión del inventario: el servicio lo invoca **después** de que
 * una transacción de movimientos tuvo éxito (nunca si se rechazó por BR-21b).
 *
 * `alertas` enganchará aquí la reevaluación de la alerta de stock (BR-23:
 * stock ≤ mínimo la activa; stock > mínimo la resuelve) y devolverá
 * `alertsTriggered`. Hoy nadie se suscribe y la respuesta lleva la lista vacía.
 */

/** Un ingrediente cuyo stock cambió. */
export interface StockChangedEvent {
  ingredientId: string;
  /** Stock en unidad base antes y después de la transacción (3 decimales no garantizados: texto exacto). */
  stockBefore: string;
  stockAfter: string;
  /** Tipos de los movimientos aplicados a este ingrediente en la transacción. */
  movementTypes: readonly MovementType[];
}

export interface InventoryEventOutcome {
  /** Alertas activadas o resueltas; las llena la tarea `alertas` (BR-22, BR-23). */
  readonly alertsTriggered?: readonly unknown[];
}

export interface InventoryEvents {
  /** El stock de un ingrediente cambió por un movimiento manual o por preparación. */
  onStockChanged?(
    event: StockChangedEvent,
  ): InventoryEventOutcome | undefined | Promise<InventoryEventOutcome | undefined>;
}
