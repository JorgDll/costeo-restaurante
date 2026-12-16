import type { AffectedDishDto, AlertTriggeredDto } from "@costeo/shared";
import { describeErrorForLog } from "../../middleware/errors";

/**
 * Puntos de extensión del módulo de ingredientes.
 *
 * El servicio de ingredientes invoca estos hooks **después** de que la
 * escritura tuvo éxito, dentro de la misma petición. Cada hook puede devolver
 * lo que provocó el cambio, y la respuesta de la petición lo informa.
 *
 * - `platos-api` engancha aquí el cálculo de los platos afectados (BR-15):
 *   `createDishRecalculationEvents`, en `modules/dishes/events.ts`, devuelve
 *   los platos activos que usan el ingrediente con su costo ya recalculado.
 *   El costo de los platos es derivado y se recalcula al consultar (BR-14):
 *   este hook solo lo informa.
 * - `alertas` enganchará aquí la reevaluación de alertas de stock y de margen
 *   (BR-22, BR-23) devolviendo `alertsTriggered`. Para sumarse a los platos sin
 *   reemplazarlos se compone con `mergeIngredientEvents`.
 */

/** Dato de un ingrediente que cambió y que puede mover costos o umbrales. */
export type IngredientChange =
  /** La merma (BR-10, BR-11): cambia el costo efectivo de las recetas que lo usan. */
  | "waste"
  /** El stock mínimo (BR-23): cambia el umbral de la alerta de stock. */
  | "minStock"
  /** Se activó o desactivó (BR-45): un ingrediente desactivado no genera alertas de stock. */
  | "active";

/** Lo que un suscriptor devolvió al procesar un evento. */
export interface IngredientEventOutcome {
  /** Platos activos que usan el ingrediente (BR-15). */
  readonly affectedDishes?: readonly AffectedDishDto[];
  /** Alertas activadas o resueltas; las llena la tarea `alertas` (BR-22, BR-23). */
  readonly alertsTriggered?: readonly AlertTriggeredDto[];
}

type IngredientEventResult =
  IngredientEventOutcome | undefined | Promise<IngredientEventOutcome | undefined>;

export interface IngredientEvents {
  /**
   * Se creó un ingrediente (sin compras: stock 0). `alertas` lo evalúa igual
   * que la semilla (BR-23): con stock 0 y mínimo 0 nace con su alerta.
   */
  onIngredientCreated?(event: { ingredientId: string }): IngredientEventResult;
  /**
   * Se registró una compra: el costo vigente (BR-06) y el stock (BR-20) pueden
   * haber cambiado. Devuelve los platos afectados por el nuevo precio y, con
   * la tarea `alertas`, las alertas de stock y de margen reevaluadas.
   */
  onPurchaseRegistered?(event: { ingredientId: string; purchaseId: string }): IngredientEventResult;
  /**
   * Cambió un dato que afecta costos o umbrales: la merma (BR-10, BR-11) o el
   * stock mínimo (BR-23). `changes` dice cuáles, para que cada suscriptor
   * decida si le corresponde reevaluar.
   */
  onIngredientUpdated?(event: {
    ingredientId: string;
    changes: readonly IngredientChange[];
  }): IngredientEventResult;
}

/** Una escritura ya confirmada no se deshace si un hook falla: quien engancha decide si aísla sus fallos. */
type Subscriber = NonNullable<IngredientEvents>;

function mergeOutcomes(
  outcomes: readonly (IngredientEventOutcome | undefined)[],
): IngredientEventOutcome {
  const affectedById = new Map<string, AffectedDishDto>();
  const alertsTriggered: AlertTriggeredDto[] = [];
  for (const outcome of outcomes) {
    // Sin repetir un plato aunque más de un suscriptor lo informe.
    for (const dish of outcome?.affectedDishes ?? []) affectedById.set(dish.id, dish);
    alertsTriggered.push(...(outcome?.alertsTriggered ?? []));
  }
  return {
    affectedDishes: [...affectedById.values()],
    ...(alertsTriggered.length > 0 ? { alertsTriggered } : {}),
  };
}

/**
 * Reúne varios suscriptores en un solo `IngredientEvents`: se ejecutan todos
 * por evento y sus resultados se combinan. Los suscriptores ausentes
 * (`undefined`) se ignoran.
 */
export function mergeIngredientEvents(
  ...subscribers: readonly (IngredientEvents | undefined)[]
): IngredientEvents {
  const active: Subscriber[] = subscribers.filter(
    (subscriber): subscriber is Subscriber => subscriber !== undefined,
  );
  /**
   * La escritura ya está confirmada: si un suscriptor falla no puede convertir
   * la respuesta en un 500. Se registra el fallo (sin datos sensibles) y se
   * combinan solo los resultados de los suscriptores que terminaron bien.
   */
  async function runAll(
    hook: string,
    calls: readonly Promise<IngredientEventOutcome | undefined>[],
  ): Promise<IngredientEventOutcome> {
    const settled = await Promise.allSettled(calls);
    const fulfilled: (IngredientEventOutcome | undefined)[] = [];
    for (const result of settled) {
      if (result.status === "fulfilled") fulfilled.push(result.value);
      else
        console.error(
          `[ingredients] un suscriptor de ${hook} falló:`,
          describeErrorForLog(result.reason),
        );
    }
    return mergeOutcomes(fulfilled);
  }
  return {
    onPurchaseRegistered: (event) =>
      runAll(
        "onPurchaseRegistered",
        active.map(async (subscriber) => subscriber.onPurchaseRegistered?.(event)),
      ),
    onIngredientCreated: (event) =>
      runAll(
        "onIngredientCreated",
        active.map(async (subscriber) => subscriber.onIngredientCreated?.(event)),
      ),
    onIngredientUpdated: (event) =>
      runAll(
        "onIngredientUpdated",
        active.map(async (subscriber) => subscriber.onIngredientUpdated?.(event)),
      ),
  };
}
