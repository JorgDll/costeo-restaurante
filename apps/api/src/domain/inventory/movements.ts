import { Decimal } from "../costing/decimal";

/**
 * Normalización de movimientos de inventario antes de tocar la BD (BR-20,
 * BR-21b). Funciones puras: el servicio las aplica y los repositorios
 * (Prisma y memoria) reciben ya el valor que se guarda.
 */

/** Un movimiento mal formado (bug del llamador o dato imposible): nunca un 500 opaco. */
export class InvalidMovementError extends Error {
  readonly rule = "BR-20" as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidMovementError";
  }
}

/** Forma mínima de un movimiento por crear. */
export interface MovementDraft {
  ingredientId: string;
  type: string;
  quantityBase: string;
  reason: string;
  orderLineId?: string | null;
}

/**
 * Misma regla que los `CHECK` de `inventory_movements` (DATABASE.md §1):
 * las salidas son negativas, `AJUSTE` no es 0 y lleva motivo, y toda
 * `SALIDA_PREPARACION` lleva su línea de orden. `ENTRADA` no se crea aquí: la
 * crea la compra (BR-20).
 *
 * La cantidad se redondea a los 3 decimales de la columna `numeric(12,3)`
 * (half-up, BR-02) **antes** de agregar y comparar: así la BD, la memoria y la
 * comprobación de BR-21b ven exactamente el mismo valor (dos salidas de
 * -0.0005 no pueden colarse sobre un stock de 0.001). Si el redondeo da 0, el
 * movimiento se rechaza.
 */
export function normalizeMovement<T extends MovementDraft>(draft: T): T {
  if (draft.type === "ENTRADA") {
    throw new InvalidMovementError("Las entradas las crea la compra, no un movimiento manual.");
  }
  let quantity: Decimal;
  try {
    quantity = new Decimal(draft.quantityBase);
  } catch {
    throw new InvalidMovementError("La cantidad del movimiento no es un decimal válido.");
  }
  if (!quantity.isFinite()) {
    throw new InvalidMovementError("La cantidad del movimiento no es un decimal válido.");
  }
  const rounded = quantity.toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
  if (rounded.isZero()) {
    throw new InvalidMovementError("La cantidad del movimiento queda en 0 con 3 decimales.");
  }
  if (draft.type !== "AJUSTE" && !rounded.isNegative()) {
    throw new InvalidMovementError("Las salidas se registran con cantidad negativa.");
  }
  if (draft.type === "AJUSTE" && draft.reason.trim() === "") {
    throw new InvalidMovementError("Un ajuste exige el motivo.");
  }
  if (
    draft.type === "SALIDA_PREPARACION" &&
    (draft.orderLineId === undefined || draft.orderLineId === null || draft.orderLineId === "")
  ) {
    throw new InvalidMovementError("Una salida por preparación exige la línea de orden.");
  }
  return { ...draft, quantityBase: rounded.toFixed(3) };
}
