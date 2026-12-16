import type { Env } from "../../config/env";
import type { AppDeps } from "../../deps";
import { getPrisma } from "../../lib/prisma";
import { describeErrorForLog } from "../../middleware/errors";
import type { DishEvents } from "../dishes/events";
import { type IngredientEvents, mergeIngredientEvents } from "../ingredients/events";
import type { InventoryEvents } from "../inventory/events";
import type { SettingsEvents } from "../settings/events";
import { createAlertEvents } from "./events";
import { createSmtpNotifier } from "./notifier";
import { createPrismaAlertRepository } from "./repository";
import { createAlertEvaluator } from "./service";

/**
 * Une las alertas con el resto de la app. Sin `deps.alerts` (p. ej. pruebas de
 * otros módulos con repositorios en memoria) no se evalúa nada y los eventos
 * quedan como los trajo `deps`.
 */
export function createAlertsModule(env: Env, deps: AppDeps) {
  const repository = deps.alerts ?? createPrismaAlertRepository(getPrisma);
  const events =
    deps.alerts === undefined
      ? undefined
      : createAlertEvents(
          createAlertEvaluator({
            alerts: deps.alerts,
            dishes: deps.dishes,
            ingredients: deps.ingredients,
            inventory: deps.inventory,
            settings: deps.settings,
            notifier: deps.alertNotifier ?? createSmtpNotifier(env.smtp),
            ...(deps.clock === undefined ? {} : { now: deps.clock }),
          }),
        );
  return {
    repository,
    ingredientEvents: (dishEvents: IngredientEvents): IngredientEvents =>
      mergeIngredientEvents(dishEvents, events?.ingredientEvents, deps.ingredientEvents),
    inventoryEvents: mergeInventoryEvents(events?.inventoryEvents, deps.inventoryEvents),
    dishEvents: events?.dishEvents satisfies DishEvents | undefined,
    settingsEvents: events?.settingsEvents satisfies SettingsEvents | undefined,
  };
}

/** Los suscriptores de inventario se ejecutan todos; el resultado combina sus alertas. */
function mergeInventoryEvents(
  ...subscribers: readonly (InventoryEvents | undefined)[]
): InventoryEvents | undefined {
  const active = subscribers.filter((s): s is InventoryEvents => s?.onStockChanged !== undefined);
  if (active.length <= 1) return active[0];
  return {
    async onStockChanged(event) {
      const alertsTriggered: unknown[] = [];
      for (const subscriber of active) {
        try {
          const outcome = await subscriber.onStockChanged?.(event);
          alertsTriggered.push(...(outcome?.alertsTriggered ?? []));
        } catch (error) {
          console.error(
            "[inventory] un suscriptor de onStockChanged falló:",
            describeErrorForLog(error),
          );
        }
      }
      return { alertsTriggered };
    },
  };
}
