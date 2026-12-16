import type { AlertType } from "@costeo/shared";

/** Tipo de alerta en palabras de dueño (BR-22, BR-23). */
export const TYPE_LABEL: Record<AlertType, string> = {
  MARGEN_BAJO: "Margen bajo",
  STOCK_BAJO: "Stock bajo",
};

/** A dónde lleva cada alerta para actuar sobre ella (DESIGN.md §4, flujo 3). */
export function targetLink(alert: {
  type: AlertType;
  dishId: string | null;
  ingredientId: string | null;
}): { to: string; label: string } | null {
  if (alert.type === "MARGEN_BAJO" && alert.dishId !== null) {
    return { to: `/dishes/${alert.dishId}`, label: "Ajustar el precio" };
  }
  if (alert.type === "STOCK_BAJO" && alert.ingredientId !== null) {
    return { to: `/ingredients/${alert.ingredientId}`, label: "Registrar una compra" };
  }
  return null;
}
