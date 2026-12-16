import type { AlertTriggeredDto } from "@costeo/shared";
import type { DishEvents } from "../dishes/events";
import type { IngredientEvents } from "../ingredients/events";
import type { InventoryEvents } from "../inventory/events";
import type { SettingsEvents } from "../settings/events";
import { type AlertEvaluator, logEvaluationFailure } from "./service";

/**
 * Suscriptores de la tarea `alertas` en los puntos de extensión de los demás
 * módulos. Cada uno evalúa **después** de la escritura confirmada y aísla sus
 * fallos: una alerta que no se pudo evaluar no revierte ni rompe la operación.
 *
 * - Compra (cambia el precio vigente y el stock): margen de los platos que
 *   usan el ingrediente (BR-22, BR-15) y stock del ingrediente (BR-23).
 * - Merma o stock mínimo del ingrediente: margen de sus platos / stock.
 * - Movimiento de inventario: stock (BR-23).
 * - Precio de venta, receta o estado de un plato: su margen (BR-22).
 * - Margen mínimo (BR-18): todos los platos.
 */
export interface AlertEvents {
  ingredientEvents: IngredientEvents;
  inventoryEvents: InventoryEvents;
  dishEvents: DishEvents;
  settingsEvents: SettingsEvents;
}

type Outcome = { alertsTriggered: readonly AlertTriggeredDto[] };

async function guarded(
  scope: string,
  run: () => Promise<AlertTriggeredDto[][]>,
): Promise<Outcome | undefined> {
  try {
    return { alertsTriggered: (await run()).flat() };
  } catch (error) {
    logEvaluationFailure(scope, error);
    return undefined;
  }
}

export function createAlertEvents(evaluator: AlertEvaluator): AlertEvents {
  return {
    ingredientEvents: {
      onIngredientCreated: ({ ingredientId }) =>
        guarded("el ingrediente nuevo", async () => [await evaluator.evaluateStock(ingredientId)]),
      onPurchaseRegistered: ({ ingredientId }) =>
        guarded("la compra", async () => [
          await evaluator.evaluateStock(ingredientId),
          await evaluator.evaluateDishesUsing(ingredientId),
        ]),
      onIngredientUpdated: ({ ingredientId, changes }) =>
        guarded("el ingrediente", async () => [
          changes.includes("minStock") || changes.includes("active")
            ? await evaluator.evaluateStock(ingredientId)
            : [],
          changes.includes("waste") ? await evaluator.evaluateDishesUsing(ingredientId) : [],
        ]),
    },
    inventoryEvents: {
      onStockChanged: ({ ingredientId }) =>
        guarded("el movimiento", async () => [await evaluator.evaluateStock(ingredientId)]),
    },
    dishEvents: {
      onDishChanged: async ({ dishId }) => {
        await guarded("el plato", async () => [await evaluator.evaluateDish(dishId)]);
      },
    },
    settingsEvents: {
      onSettingsUpdated: async ({ minMarginChanged }) => {
        if (!minMarginChanged) return;
        await guarded("la configuración", async () => [await evaluator.evaluateAllDishes()]);
      },
    },
  };
}
