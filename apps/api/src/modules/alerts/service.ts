import {
  type AlertCountDto,
  type AlertDto,
  type AlertListQuery,
  type AlertTriggeredDto,
  type AlertType,
  type Paginated,
  type Role,
  visibleAlertTypes,
} from "@costeo/shared";
import { type AlertDecision, evaluateMarginAlert, evaluateStockAlert } from "../../domain/alerts";
import { Decimal, serializePercentage, serializeQuantity, toDecimal } from "../../domain/costing";
import { describeErrorForLog } from "../../middleware/errors";
import type { DishRepository } from "../dishes/repository";
import { dishMarginsOf } from "../dishes/service";
import type { IngredientRepository } from "../ingredients/repository";
import type { InventoryRepository } from "../inventory/repository";
import type { SettingsRepository } from "../settings/repository";
import type { AlertNotifier } from "./notifier";
import type { AlertRecord, AlertRepository } from "./repository";

/**
 * Evaluación de alertas (BR-22 a BR-25). El evaluador puro decide
 * (`domain/alerts`); este servicio lee los datos, aplica la decisión sobre el
 * repositorio y avisa por correo **una sola vez** al activar. Todo corre
 * **después** de que la operación que lo provocó ya se confirmó: un fallo aquí
 * (BD, SMTP) nunca la revierte; se registra sin datos sensibles.
 */

export interface AlertServiceDeps {
  alerts: AlertRepository;
  dishes: DishRepository;
  ingredients: IngredientRepository;
  inventory: InventoryRepository;
  settings: SettingsRepository;
  /** `null`: no se envía correo (la semilla inicial deja las alertas sin avisar). */
  notifier: AlertNotifier | null;
  /** Reloj inyectable; por defecto el del sistema. */
  now?: () => Date;
}

/** Tope de `numeric(14,6)`: un margen absurdo (costo enorme) no debe romper el INSERT. */
const MAX_STORED = new Decimal("99999999.999999");

function storable(value: string | null): string {
  if (value === null) return "0";
  const decimal = toDecimal(value);
  const clamped = decimal.abs().greaterThan(MAX_STORED)
    ? MAX_STORED.times(decimal.isNegative() ? -1 : 1)
    : decimal;
  return clamped.toFixed(6);
}

function triggeredDto(alert: AlertRecord): AlertTriggeredDto {
  return {
    id: alert.id,
    type: alert.type,
    status: alert.status,
    ...(alert.dishId === null ? {} : { dishId: alert.dishId }),
    ...(alert.ingredientId === null ? {} : { ingredientId: alert.ingredientId }),
    // El correo sale en segundo plano: al responder siempre está pendiente (false).
    emailSent: false,
  };
}

/**
 * Aplica la decisión del evaluador. Devuelve la alerta si se **activó** ahora
 * (la única que se informa y notifica); `null` en cualquier otro caso.
 */
async function apply(
  deps: AlertServiceDeps,
  type: AlertType,
  targetId: string,
  current: AlertRecord | null,
  decision: AlertDecision,
): Promise<AlertRecord | null> {
  const now = (deps.now ?? (() => new Date()))();
  switch (decision.action) {
    case "NONE":
      return null;
    case "REFRESH":
      if (current !== null) {
        await deps.alerts.refresh(current.id, {
          message: decision.message,
          observedValue: storable(decision.observedValue),
        });
      }
      return null;
    case "RESOLVE":
      if (current !== null) await deps.alerts.resolve(current.id, now);
      return null;
    case "ACTIVATE": {
      // BR-24: si otra solicitud se adelantó, el índice único responde `null`
      // y no hay alerta nueva ni correo.
      const created = await deps.alerts.createActive({
        type,
        targetId,
        message: decision.message,
        observedValue: storable(decision.observedValue),
        threshold: storable(decision.threshold),
        triggeredAt: now,
      });
      if (created === null) return null;
      return created;
    }
  }
}

/**
 * BR-25: el correo sale **en segundo plano**, después de que la operación ya
 * respondió: un SMTP lento o caído nunca retrasa ni rompe la petición. Un solo
 * intento por alerta; si falla se registra y `emailSent` queda en `false`.
 * Una evaluación que activó varias alertas manda **un solo correo resumen**.
 */
function dispatchInBackground(deps: AlertServiceDeps, alerts: readonly AlertRecord[]): void {
  const notifier = deps.notifier;
  if (notifier === null || alerts.length === 0) return;
  const task = (async () => {
    try {
      const { alertEmailTo } = await deps.settings.get();
      await notifier.send({ to: alertEmailTo, alerts });
    } catch (error) {
      console.error(
        `[alerts] no se pudo enviar el correo de ${alerts.length} alerta(s):`,
        describeErrorForLog(error),
      );
      return;
    }
    // El envío salió bien: un fallo al registrarlo no es un fallo de envío.
    try {
      for (const alert of alerts) await deps.alerts.markEmailSent(alert.id);
    } catch (error) {
      console.error(
        "[alerts] el correo salió pero no se pudo registrar emailSent:",
        describeErrorForLog(error),
      );
    }
  })();
  inFlight.add(task);
  void task.finally(() => inFlight.delete(task));
}

/** Envíos en segundo plano que aún no terminan. */
const inFlight = new Set<Promise<void>>();

/**
 * Espera a que terminen los correos en segundo plano. Lo usan las pruebas y un
 * cierre ordenado del servidor; la API nunca espera por ellos al responder.
 */
export async function flushAlertEmails(): Promise<void> {
  while (inFlight.size > 0) await Promise.all([...inFlight]);
}

export interface AlertEvaluator {
  /** BR-23: reevalúa la alerta de stock de un ingrediente. */
  evaluateStock(ingredientId: string): Promise<AlertTriggeredDto[]>;
  /** BR-22: reevalúa la alerta de margen de un plato. */
  evaluateDish(dishId: string): Promise<AlertTriggeredDto[]>;
  /** BR-22, BR-15: reevalúa los platos cuya receta usa el ingrediente. */
  evaluateDishesUsing(ingredientId: string): Promise<AlertTriggeredDto[]>;
  /** BR-22, BR-18: reevalúa todos los platos (cambió el margen mínimo). */
  evaluateAllDishes(): Promise<AlertTriggeredDto[]>;
  /** BR-23: reevalúa todos los ingredientes (semilla inicial). */
  evaluateAllStock(): Promise<AlertTriggeredDto[]>;
}

export function createAlertEvaluator(deps: AlertServiceDeps): AlertEvaluator {
  const dishDeps = { dishes: deps.dishes, ingredients: deps.ingredients, settings: deps.settings };

  async function evaluateDishes(dishes: Awaited<ReturnType<DishRepository["list"]>>) {
    const created: AlertRecord[] = [];
    // Una sola lectura de las alertas activas, no una por plato.
    const active = new Map(
      (await deps.alerts.listActive("MARGEN_BAJO")).map((alert) => [alert.dishId, alert]),
    );
    for (const { dish, marginPct, minMarginPct } of await dishMarginsOf(dishDeps, dishes)) {
      const current = active.get(dish.id) ?? null;
      const decision = evaluateMarginAlert({
        dishName: dish.name,
        dishActive: dish.active,
        marginPct: marginPct === null ? null : marginPct.toString(),
        minMarginPct,
        hasActiveAlert: current !== null,
      });
      const activated = await apply(deps, "MARGEN_BAJO", dish.id, current, decision);
      if (activated !== null) created.push(activated);
    }
    dispatchInBackground(deps, created);
    return created.map(triggeredDto);
  }

  type StockEntry = {
    ingredient: { id: string; name: string; active: boolean; minStock: string; baseUnit: string };
    stock: string;
  };

  /** Evalúa un ingrediente; devuelve la alerta si se activó ahora (sin avisar: lo hace quien llama). */
  async function evaluateIngredientStock(
    entry: StockEntry,
    current: AlertRecord | null,
  ): Promise<AlertRecord | null> {
    const { ingredient, stock } = entry;
    const decision = evaluateStockAlert({
      ingredientName: ingredient.name,
      ingredientActive: ingredient.active,
      stock,
      minStock: ingredient.minStock,
      baseUnit: ingredient.baseUnit,
      hasActiveAlert: current !== null,
    });
    return apply(deps, "STOCK_BAJO", ingredient.id, current, decision);
  }

  return {
    async evaluateStock(ingredientId) {
      const entry = await deps.inventory.findStock(ingredientId);
      if (entry === null) return [];
      const activated = await evaluateIngredientStock(
        entry,
        await deps.alerts.findActive("STOCK_BAJO", ingredientId),
      );
      if (activated === null) return [];
      dispatchInBackground(deps, [activated]);
      return [triggeredDto(activated)];
    },
    async evaluateDish(dishId) {
      const dish = await deps.dishes.findById(dishId);
      return dish === null ? [] : evaluateDishes([dish]);
    },
    async evaluateDishesUsing(ingredientId) {
      return evaluateDishes(await deps.dishes.list({ usesIngredientId: ingredientId }));
    },
    async evaluateAllDishes() {
      return evaluateDishes(await deps.dishes.list({}));
    },
    async evaluateAllStock() {
      const created: AlertRecord[] = [];
      const active = new Map(
        (await deps.alerts.listActive("STOCK_BAJO")).map((alert) => [alert.ingredientId, alert]),
      );
      for (const entry of await deps.inventory.listStock()) {
        const activated = await evaluateIngredientStock(
          entry,
          active.get(entry.ingredient.id) ?? null,
        );
        if (activated !== null) created.push(activated);
      }
      dispatchInBackground(deps, created);
      return created.map(triggeredDto);
    },
  };
}

/** Texto para el log: las pruebas y los suscriptores lo reutilizan. */
export function logEvaluationFailure(scope: string, error: unknown): void {
  console.error(`[alerts] la evaluación de ${scope} falló:`, describeErrorForLog(error));
}

function toDto(record: AlertRecord, role: Role): AlertDto {
  const isMargin = record.type === "MARGEN_BAJO";
  const format = isMargin ? serializePercentage : serializeQuantity;
  return {
    id: record.id,
    type: record.type,
    status: record.status,
    dishId: record.dishId,
    ingredientId: record.ingredientId,
    targetName: record.targetName,
    message: record.message,
    observedValue: format(record.observedValue),
    threshold: format(record.threshold),
    triggeredAt: record.triggeredAt.toISOString(),
    resolvedAt: record.resolvedAt === null ? null : record.resolvedAt.toISOString(),
    // El correo es asunto del administrador: INVENTARIO no recibe ese dato.
    ...(role === "ADMIN" ? { emailSent: record.emailSent } : {}),
  };
}

/** Tipos que el rol puede ver, acotados por el filtro `type` (BR-42). */
function typesFor(role: Role, requested: AlertType | undefined): AlertType[] {
  const visible = visibleAlertTypes(role);
  return visible.filter((type) => requested === undefined || type === requested);
}

/** GET /alerts — INVENTARIO solo ve las de stock (BR-42). */
export async function listAlerts(
  alerts: AlertRepository,
  role: Role,
  query: AlertListQuery,
): Promise<Paginated<AlertDto>> {
  const types = typesFor(role, query.type);
  const { page, pageSize } = query;
  if (types.length === 0) return { data: [], page, pageSize, total: 0 };
  const { items, total } = await alerts.list({
    ...(query.status === undefined ? {} : { status: query.status }),
    types,
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { data: items.map((item) => toDto(item, role)), page, pageSize, total };
}

/** GET /alerts/count — las activas que el rol puede ver (AC-S2-07). */
export async function countActiveAlerts(
  alerts: AlertRepository,
  role: Role,
): Promise<AlertCountDto> {
  const types = typesFor(role, undefined);
  return { active: types.length === 0 ? 0 : await alerts.countActive(types) };
}
