import type {
  InventoryItemDto,
  InventoryListDto,
  InventoryListQuery,
  MovementCreateInput,
  MovementDto,
  MovementRegistration,
  Paginated,
  StockStatus,
} from "@costeo/shared";
import {
  assertCompatibleUnits,
  convertToBaseUnit,
  type Decimal,
  serializeQuantity,
  toDecimal,
} from "../../domain/costing";
import { InvalidMovementError, normalizeMovement } from "../../domain/inventory/movements";
import { ApiError, describeErrorForLog } from "../../middleware/errors";
import type { IngredientRecord } from "../ingredients/repository";
import type { InventoryEvents } from "./events";
import {
  InsufficientStockError,
  InventoryIngredientInactiveError,
  InventoryIngredientNotFoundError,
  type InventoryRepository,
  type KardexRecord,
  type MovementRecord,
  type NewMovement,
  type RecordOptions,
  type RecordResult,
  type StockEntry,
} from "./repository";

const NOT_FOUND = "No existe el ingrediente.";
// BR-45: un ingrediente desactivado no recibe movimientos manuales.
const INACTIVE_INGREDIENT =
  "El ingrediente está desactivado: reactívalo antes de registrar movimientos de inventario.";
const INSUFFICIENT_STOCK =
  "El stock no alcanza: el movimiento dejaría el inventario por debajo de 0 (BR-21b).";

/** Tope de `numeric(12,3)`, igual que en las compras (refs #6). */
const MAX_BASE_QUANTITY = toDecimal("999999999.999");

export interface InventoryServiceDeps {
  inventory: InventoryRepository;
  /** Punto de extensión para las alertas de stock (BR-23). */
  events?: InventoryEvents | undefined;
}

/**
 * Estado del stock frente al mínimo (BR-23). Sin existencias es `SIN_STOCK`
 * aunque el mínimo sea 0; con existencias pero igual o por debajo del mínimo,
 * `BAJO`.
 */
export function stockStatus(stock: Decimal, minStock: Decimal): StockStatus {
  if (stock.lessThanOrEqualTo(0)) return "SIN_STOCK";
  return stock.lessThanOrEqualTo(minStock) ? "BAJO" : "OK";
}

function toItemDto(ingredient: IngredientRecord, stock: string): InventoryItemDto {
  return {
    ingredientId: ingredient.id,
    name: ingredient.name,
    category: ingredient.category,
    baseUnit: ingredient.baseUnit,
    active: ingredient.active,
    stock: serializeQuantity(stock),
    minStock: serializeQuantity(ingredient.minStock),
    status: stockStatus(toDecimal(stock), toDecimal(ingredient.minStock)),
  };
}

function toMovementDto(record: MovementRecord, balanceAfter: string): MovementDto {
  return {
    id: record.id,
    ingredientId: record.ingredientId,
    type: record.type,
    quantityBase: serializeQuantity(record.quantityBase),
    balanceAfter: serializeQuantity(balanceAfter),
    reason: record.reason,
    purchaseId: record.purchaseId,
    orderLineId: record.orderLineId,
    createdById: record.createdById,
    occurredAt: record.occurredAt.toISOString(),
  };
}

/** GET /inventory — stock por ingrediente, con filtros y resumen por estado. */
export async function listInventory(
  deps: InventoryServiceDeps,
  query: Pick<InventoryListQuery, "status" | "q" | "includeInactive" | "page" | "pageSize">,
): Promise<InventoryListDto> {
  const entries = await deps.inventory.listStock();
  const needle = query.q?.toLocaleLowerCase("es") ?? "";
  const scoped = entries
    .filter(
      (entry) =>
        (query.includeInactive || entry.ingredient.active) &&
        (needle === "" || entry.ingredient.name.toLocaleLowerCase("es").includes(needle)),
    )
    .map((entry) => toItemDto(entry.ingredient, entry.stock));
  const summary = {
    ok: scoped.filter((item) => item.status === "OK").length,
    low: scoped.filter((item) => item.status === "BAJO").length,
    empty: scoped.filter((item) => item.status === "SIN_STOCK").length,
  };
  const filtered =
    query.status === undefined ? scoped : scoped.filter((i) => i.status === query.status);
  const start = (query.page - 1) * query.pageSize;
  return {
    data: filtered.slice(start, start + query.pageSize),
    page: query.page,
    pageSize: query.pageSize,
    total: filtered.length,
    summary,
  };
}

/** GET /inventory/:ingredientId/movements — kardex, del más reciente al más antiguo. */
export async function getKardex(
  deps: InventoryServiceDeps,
  ingredientId: string,
  page: number,
  pageSize: number,
): Promise<Paginated<MovementDto>> {
  const stock = await deps.inventory.findStock(ingredientId);
  if (stock === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  const { items, total } = await deps.inventory.listKardex(ingredientId, {
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    data: items.map((row: KardexRecord) => toMovementDto(row, row.balanceAfter)),
    page,
    pageSize,
    total,
  };
}

/**
 * Registra movimientos de inventario **todos o ninguno** y avisa a los
 * suscriptores (BR-23). Es la función que reutiliza `facturacion` para las
 * `SALIDA_PREPARACION` al pasar una línea a "En cocina" (BR-21).
 *
 * BR-21b: si algún ingrediente quedaría con stock negativo responde `422` con
 * `details` = `{ rule, ingredient, required, available, unit }` por cada
 * ingrediente que falta, y no se guarda nada. El bloqueo de las filas lo hace
 * el repositorio dentro de la transacción, así que dos solicitudes
 * simultáneas sobre el mismo ingrediente no pueden dejarlo bajo 0.
 */
export async function recordStockMovements(
  deps: InventoryServiceDeps,
  entries: readonly NewMovement[],
  options: RecordOptions,
): Promise<RecordResult & { alertsTriggered: unknown[] }> {
  // Sin movimientos no hay nada que bloquear ni guardar, salvo que el
  // llamador necesite su escritura transaccional igualmente.
  if (entries.length === 0 && options.withinTransaction === undefined) {
    return { movements: [], changes: [], alertsTriggered: [] };
  }

  // Validación y redondeo a 3 decimales ANTES de agregar y comparar: BR-21b se
  // decide con el mismo valor que se guarda (numeric(12,3)).
  let normalized: NewMovement[];
  try {
    normalized = entries.map((entry) => normalizeMovement(entry));
  } catch (error) {
    if (error instanceof InvalidMovementError) {
      throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
        { rule: error.rule, message: error.message },
      ]);
    }
    throw error;
  }

  let result: RecordResult;
  try {
    result = await deps.inventory.recordMovements(normalized, options);
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      throw new ApiError(
        422,
        "BUSINESS_RULE",
        INSUFFICIENT_STOCK,
        error.shortages.map((shortage) => ({
          rule: "BR-21b",
          ingredient: shortage.name,
          ingredientId: shortage.ingredientId,
          required: serializeQuantity(shortage.required),
          available: serializeQuantity(shortage.available),
          unit: shortage.baseUnit,
        })),
      );
    }
    if (error instanceof InventoryIngredientNotFoundError) {
      throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
    }
    if (error instanceof InventoryIngredientInactiveError) {
      throw new ApiError(409, "CONFLICT", INACTIVE_INGREDIENT);
    }
    throw error;
  }

  // Punto de extensión: tras el commit, las alertas de stock (BR-23) se reevalúan.
  const alertsTriggered: unknown[] = [];
  for (const change of result.changes) {
    // El movimiento ya está guardado: si un suscriptor falla se registra y se
    // responde éxito (como el SMTP en BR-25). Un 500 aquí haría que el cliente
    // reintente y duplique la merma.
    try {
      const outcome = await deps.events?.onStockChanged?.({
        ingredientId: change.ingredientId,
        stockBefore: change.before,
        stockAfter: change.after,
        movementTypes: result.movements
          .filter((movement) => movement.ingredientId === change.ingredientId)
          .map((movement) => movement.type),
      });
      alertsTriggered.push(...(outcome?.alertsTriggered ?? []));
    } catch (error) {
      console.error("[inventory] onStockChanged falló tras el commit:", describeErrorForLog(error));
    }
  }
  return { ...result, alertsTriggered };
}

/**
 * POST /inventory/movements — `SALIDA_MERMA` o `AJUSTE` (BR-20). La cantidad
 * se convierte a la unidad base con el motor (BR-04) y lleva su signo: la
 * merma siempre resta; el ajuste suma o resta según lo enviado.
 */
export async function registerManualMovement(
  deps: InventoryServiceDeps,
  actorId: string,
  input: MovementCreateInput,
): Promise<MovementRegistration> {
  const current = await deps.inventory.findStock(input.ingredientId);
  if (current === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  const { ingredient } = current;
  if (!ingredient.active) throw new ApiError(409, "CONFLICT", INACTIVE_INGREDIENT);

  // BR-04: la unidad enviada debe ser de la familia del ingrediente (400 si no).
  const unit = input.unit ?? ingredient.baseUnit;
  assertCompatibleUnits(unit, ingredient.baseUnit);
  const converted = convertToBaseUnit(input.quantity, unit, ingredient.baseUnit);
  if (converted.abs().greaterThan(MAX_BASE_QUANTITY)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
      { path: "quantity", message: "La cantidad en unidad base no puede pasar de 999999999.999." },
    ]);
  }
  const signed = input.type === "SALIDA_MERMA" ? converted.abs().negated() : converted;
  const reason = input.reason?.trim() ?? "";

  const result = await recordStockMovements(
    deps,
    [
      {
        ingredientId: ingredient.id,
        type: input.type,
        quantityBase: signed.toString(),
        reason: reason === "" ? "Merma" : reason,
        createdById: actorId,
      },
    ],
    { requireActive: true },
  );

  const movement = result.movements[0];
  const change = result.changes[0];
  if (movement === undefined || change === undefined) {
    throw new Error("El repositorio no devolvió el movimiento registrado.");
  }
  return {
    movement: toMovementDto(movement, change.after),
    item: toItemDto(ingredient, change.after),
    alertsTriggered: result.alertsTriggered,
  };
}

export type { StockEntry };
