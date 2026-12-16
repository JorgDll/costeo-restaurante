import type { AffectedDishDto } from "@costeo/shared";
import { describeErrorForLog } from "../../middleware/errors";
import type { IngredientEvents } from "../ingredients/events";
import { affectedDishesOf, type DishServiceDeps } from "./service";

/**
 * Enganche de los platos en `IngredientEvents` (punto de extensión O2).
 *
 * El costo de un plato es derivado: se recalcula con los precios vigentes en
 * cada consulta (BR-14), así que aquí no hay nada que reescribir. Lo que sí se
 * hace es informar qué platos activos usan el ingrediente y cómo les queda el
 * costo con el dato nuevo (BR-15): la respuesta de la compra y del cambio de
 * merma lo devuelve en `affectedDishes`.
 *
 * La tarea `alertas` reevalúa las alertas de margen de esos platos (BR-22)
 * desde su propio suscriptor, compuesto con este mediante
 * `mergeIngredientEvents`.
 *
 * Una compra o una edición ya confirmada no se deshace si este cálculo falla:
 * el error se registra y la respuesta no lleva platos afectados.
 */
export function createDishRecalculationEvents(deps: DishServiceDeps): IngredientEvents {
  async function report(
    ingredientId: string,
  ): Promise<{ affectedDishes: AffectedDishDto[] } | undefined> {
    try {
      return { affectedDishes: await affectedDishesOf(deps, ingredientId) };
    } catch (error) {
      console.error(
        "[dishes] no se pudieron calcular los platos afectados:",
        describeErrorForLog(error),
      );
      return undefined;
    }
  }
  return {
    // BR-15: el precio vigente cambió para todos los platos que usan el ingrediente.
    onPurchaseRegistered: ({ ingredientId }) => report(ingredientId),
    // Solo la merma mueve el costo de los platos; el stock mínimo, no (BR-10, BR-23).
    onIngredientUpdated: ({ ingredientId, changes }) =>
      changes.includes("waste") ? report(ingredientId) : undefined,
  };
}

/** Qué cambió en el plato. */
export type DishChange = "created" | "salePrice" | "recipe" | "active";

/**
 * Punto de extensión de los platos: se invoca **después** de guardar un cambio
 * que mueve el margen (precio de venta, receta o estado). `alertas` reevalúa
 * la alerta de margen del plato (BR-22). Un fallo del suscriptor no cambia la
 * respuesta.
 */
export interface DishEvents {
  onDishChanged?(event: { dishId: string; changes: readonly DishChange[] }): void | Promise<void>;
}
