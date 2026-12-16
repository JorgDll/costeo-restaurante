import type {
  AffectedDishDto,
  AlertTriggeredDto,
  IngredientCreateInput,
  IngredientDto,
  IngredientUpdateInput,
  Paginated,
  PurchaseCreateInput,
  PurchaseDto,
} from "@costeo/shared";
import { resolveWaste } from "@costeo/shared";
import {
  assertCompatibleUnits,
  calculateEffectiveUnitCost,
  calculateUnitCostBase,
  convertToBaseUnit,
  type Decimal,
  getCurrentUnitCost,
  serializeBaseUnitCost,
  serializeMoney,
  serializeQuantity,
  serializeStoredPercentage,
  serializeStoredUnitCost,
  toDecimal,
} from "../../domain/costing";
import { ApiError } from "../../middleware/errors";
import type { IngredientChange, IngredientEvents } from "./events";
import {
  IngredientInUseError,
  IngredientNameTakenError,
  type IngredientRecord,
  type IngredientRepository,
  type PurchaseRecord,
} from "./repository";

const NOT_FOUND = "No existe el ingrediente.";
const NAME_TAKEN = "Ya existe un ingrediente con ese nombre.";
// BR-45: lo usado no se borra; la alternativa es desactivarlo.
const IN_USE =
  "No se puede borrar: el ingrediente está en uso (receta, compras, movimientos o alertas). Desactívalo.";
// BR-45: un ingrediente desactivado no recibe compras; antes hay que reactivarlo.
const INACTIVE_INGREDIENT =
  "El ingrediente está desactivado: reactívalo antes de registrar compras.";

/**
 * Tope de las columnas de cantidades `numeric(12,3)` (DATABASE.md §1). La
 * unidad base se mueve por conversiones (kg → g ×1000): una compra enorme
 * desbordaría `inventory_movements.quantity_base` y la transacción fallaría
 * con 500. Se rechaza antes con el campo indicado (refs #6).
 */
const MAX_BASE_QUANTITY = toDecimal("999999999.999");

function assertStorableBaseQuantity(quantity: Decimal, field: string): void {
  if (quantity.greaterThan(MAX_BASE_QUANTITY)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
      { path: field, message: "La cantidad en unidad base no puede pasar de 999999999.999." },
    ]);
  }
}

/**
 * Estado derivado del ingrediente. El costo vigente (BR-06) sale del historial
 * con la función pura del dominio, nunca un promedio; sin compras no hay costo
 * (BR-08) y el stock es la suma de movimientos (BR-20).
 */
function buildIngredientDto(
  record: IngredientRecord,
  purchases: readonly PurchaseRecord[],
  movementSum: string | undefined,
): IngredientDto {
  const currentUnitCost = getCurrentUnitCost(purchases);
  const effectiveUnitCost =
    currentUnitCost === null ? null : calculateEffectiveUnitCost(currentUnitCost, record.wastePct);
  const stock = toDecimal(movementSum ?? "0");
  return {
    id: record.id,
    name: record.name,
    category: record.category,
    baseUnit: record.baseUnit,
    defaultPurchaseUnit: record.defaultPurchaseUnit,
    wastePct: serializeStoredPercentage(record.wastePct),
    wasteOrigin: record.wasteOrigin,
    wasteReferenceKey: record.wasteReferenceKey,
    minStock: serializeQuantity(record.minStock),
    active: record.active,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    currentUnitCost: currentUnitCost === null ? null : serializeBaseUnitCost(currentUnitCost),
    effectiveUnitCost: effectiveUnitCost === null ? null : serializeBaseUnitCost(effectiveUnitCost),
    stock: serializeQuantity(stock),
    missingPrice: currentUnitCost === null,
    // BR-23: la alerta de stock se activa igual o por debajo del mínimo.
    belowMinStock: stock.lessThanOrEqualTo(toDecimal(record.minStock)),
  };
}

/** Lee el historial y los movimientos de un ingrediente y arma su estado. */
async function ingredientState(
  repo: IngredientRepository,
  record: IngredientRecord,
): Promise<IngredientDto> {
  const [purchases, sums] = await Promise.all([
    repo.purchasesOf([record.id]),
    repo.movementSums([record.id]),
  ]);
  return buildIngredientDto(record, purchases, sums.get(record.id));
}

function toPurchaseDto(record: PurchaseRecord): PurchaseDto {
  return {
    id: record.id,
    ingredientId: record.ingredientId,
    // En la BD es @db.Date (solo el día, en UTC): se serializa como fecha de calendario.
    purchasedAt: record.purchasedAt.toISOString().slice(0, 10),
    quantity: serializeQuantity(record.quantity),
    unit: record.unit,
    totalPrice: serializeMoney(record.totalPrice),
    unitCostBase: serializeBaseUnitCost(record.unitCostBase),
    supplier: record.supplier,
    createdAt: record.createdAt.toISOString(),
  };
}

/** GET /ingredients — paginada por nombre, con costo, stock y banderas. */
export async function listIngredients(
  repo: IngredientRepository,
  page: number,
  pageSize: number,
): Promise<Paginated<IngredientDto>> {
  const { items, total } = await repo.list({ skip: (page - 1) * pageSize, take: pageSize });
  const ids = items.map((item) => item.id);
  const [purchases, sums] = await Promise.all([repo.purchasesOf(ids), repo.movementSums(ids)]);
  const byIngredient = new Map<string, PurchaseRecord[]>();
  for (const purchase of purchases) {
    const group = byIngredient.get(purchase.ingredientId) ?? [];
    group.push(purchase);
    byIngredient.set(purchase.ingredientId, group);
  }
  return {
    data: items.map((record) =>
      buildIngredientDto(record, byIngredient.get(record.id) ?? [], sums.get(record.id)),
    ),
    page,
    pageSize,
    total,
  };
}

/** GET /ingredients/:id. */
export async function getIngredient(
  repo: IngredientRepository,
  id: string,
): Promise<IngredientDto> {
  const record = await repo.findById(id);
  if (record === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return ingredientState(repo, record);
}

/** POST /ingredients — la merma se prellena desde la referencia (BR-11, BR-11b). */
export async function createIngredient(
  repo: IngredientRepository,
  input: IngredientCreateInput,
): Promise<IngredientDto> {
  const waste = resolveWaste({
    wasteReferenceKey: input.wasteReferenceKey,
    wastePct: input.wastePct,
    // La referencia debe medir su merma en la unidad base del ingrediente (refs #6).
    baseUnit: input.baseUnit,
  });
  // minStock ya llega en unidad base: se re-valida el tope de la columna por
  // si un llamador interno no pasó por Zod (refs #6).
  assertStorableBaseQuantity(toDecimal(input.minStock), "minStock");
  try {
    const record = await repo.create({
      name: input.name,
      category: input.category,
      baseUnit: input.baseUnit,
      defaultPurchaseUnit: input.defaultPurchaseUnit,
      minStock: input.minStock,
      wastePct: waste.wastePct,
      wasteOrigin: waste.wasteOrigin,
      wasteReferenceKey: waste.wasteReferenceKey,
    });
    // Ingrediente nuevo: sin compras (BR-08) y sin movimientos (BR-20).
    return buildIngredientDto(record, [], "0");
  } catch (error) {
    if (error instanceof IngredientNameTakenError) throw new ApiError(409, "CONFLICT", NAME_TAKEN);
    throw error;
  }
}

/**
 * PATCH /ingredients/:id — editar o desactivar. La unidad base no se edita
 * (invalidaría stock y compras); la familia de la unidad de compra se comprueba
 * contra la almacenada (BR-04). La merma solo cambia si se envía `wastePct` o
 * `wasteReferenceKey` (BR-11); el resto de los campos ausentes queda igual.
 * La respuesta informa los platos activos afectados cuando cambió la merma
 * (BR-15): su costo es derivado y ya se calcula con el valor nuevo.
 */
export interface IngredientUpdateResult extends IngredientDto {
  /** Platos activos que usan el ingrediente, solo si cambió su merma (BR-15); si no, vacío. */
  affectedDishes: AffectedDishDto[];
  /** Alertas activadas al cambiar el stock mínimo, la merma o el estado (BR-22, BR-23). */
  alertsTriggered: AlertTriggeredDto[];
}

export async function updateIngredient(
  repo: IngredientRepository,
  events: IngredientEvents | undefined,
  id: string,
  input: IngredientUpdateInput,
): Promise<IngredientUpdateResult> {
  const current = await repo.findById(id);
  if (current === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);

  if (input.defaultPurchaseUnit !== undefined) {
    assertCompatibleUnits(input.defaultPurchaseUnit, current.baseUnit);
  }
  if (input.minStock !== undefined) {
    // Tope de numeric(12,3), igual que al crear (refs #6).
    assertStorableBaseQuantity(toDecimal(input.minStock), "minStock");
  }
  const reselectsWaste = input.wastePct !== undefined || input.wasteReferenceKey !== undefined;
  const waste = reselectsWaste
    ? resolveWaste({
        wastePct: input.wastePct,
        wasteReferenceKey: input.wasteReferenceKey,
        // La unidad base no se edita: la referencia debe corresponder a la
        // que el ingrediente ya tiene (refs #6).
        baseUnit: current.baseUnit,
      })
    : null;

  let updated: IngredientRecord | null;
  try {
    updated = await repo.update(id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.defaultPurchaseUnit !== undefined
        ? { defaultPurchaseUnit: input.defaultPurchaseUnit }
        : {}),
      ...(input.minStock !== undefined ? { minStock: input.minStock } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      ...(waste !== null
        ? {
            wastePct: waste.wastePct,
            wasteOrigin: waste.wasteOrigin,
            wasteReferenceKey: waste.wasteReferenceKey,
          }
        : {}),
    });
  } catch (error) {
    if (error instanceof IngredientNameTakenError) throw new ApiError(409, "CONFLICT", NAME_TAKEN);
    throw error;
  }
  if (updated === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);

  // Punto de extensión (events.ts): la merma cambia el costo de los platos que
  // usan el ingrediente (BR-15) y el stock mínimo, el umbral de su alerta
  // (BR-23). Cada suscriptor decide qué reevaluar según `changes`.
  const changes: IngredientChange[] = [];
  if (waste !== null) changes.push("waste");
  if (input.minStock !== undefined) changes.push("minStock");
  if (input.active !== undefined) changes.push("active");
  const outcome =
    changes.length === 0
      ? undefined
      : await events?.onIngredientUpdated?.({ ingredientId: id, changes });

  return {
    ...(await ingredientState(repo, updated)),
    affectedDishes: [...(outcome?.affectedDishes ?? [])],
    alertsTriggered: [...(outcome?.alertsTriggered ?? [])],
  };
}

/**
 * DELETE /ingredients/:id — solo un ingrediente **sin uso** se borra; con
 * receta, compras, movimientos o alertas responde 409 y se desactiva en su
 * lugar (BR-45).
 */
export async function deleteIngredient(repo: IngredientRepository, id: string): Promise<void> {
  const record = await repo.findById(id);
  if (record === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);

  const usage = await repo.usage(id);
  const inUse =
    usage.recipeItems > 0 || usage.purchases > 0 || usage.movements > 0 || usage.alerts > 0;
  if (inUse) throw new ApiError(409, "CONFLICT", IN_USE);

  let removed: boolean;
  try {
    removed = await repo.remove(id);
  } catch (error) {
    // Carrera con un alta concurrente: la BD lo impide (RESTRICT).
    if (error instanceof IngredientInUseError) throw new ApiError(409, "CONFLICT", IN_USE);
    throw error;
  }
  if (!removed) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
}

/** GET /ingredients/:id/purchases — historial completo (BR-07), de la más reciente. */
export async function listPurchases(
  repo: IngredientRepository,
  ingredientId: string,
  page: number,
  pageSize: number,
): Promise<Paginated<PurchaseDto>> {
  const record = await repo.findById(ingredientId);
  if (record === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  const { items, total } = await repo.listPurchases(ingredientId, {
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { data: items.map(toPurchaseDto), page, pageSize, total };
}

/** Respuesta de POST /ingredients/:id/purchases (docs/API.md). */
export interface PurchaseRegistration {
  purchase: PurchaseDto;
  /** Estado ya actualizado: costo vigente (BR-06) y stock (BR-20). */
  ingredient: IngredientDto;
  /**
   * Platos activos que usan el ingrediente, con su costo recalculado con el
   * precio vigente (BR-15). Los informan los suscriptores de `IngredientEvents`
   * (`platos-api`); sin platos que lo usen, va vacío.
   */
  affectedDishes: AffectedDishDto[];
  /**
   * Alertas activadas o resueltas. **Punto de extensión**: las llena la tarea
   * `alertas` (O2, BR-22/BR-23) desde `IngredientEvents`; hoy va vacío.
   */
  alertsTriggered: AlertTriggeredDto[];
}

/**
 * POST /ingredients/:id/purchases — calcula el costo por unidad base con el
 * motor (BR-05, con BR-04 en la conversión) y registra la compra junto con su
 * movimiento ENTRADA en la misma transacción (BR-20).
 */
export async function registerPurchase(
  repo: IngredientRepository,
  events: IngredientEvents | undefined,
  ingredientId: string,
  actorId: string,
  input: PurchaseCreateInput,
): Promise<PurchaseRegistration> {
  const record = await repo.findById(ingredientId);
  if (record === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  // BR-45: desactivado = fuera de uso; la compra no se registra ni mueve stock.
  if (!record.active) throw new ApiError(409, "CONFLICT", INACTIVE_INGREDIENT);

  // BR-04 (familia) y BR-05 (cantidad y precio > 0) los valida el motor con su
  // regla citada; la capa HTTP los traduce a 400 (AC-S1-01, AC-S1-02).
  const quantityBase = convertToBaseUnit(input.quantity, input.unit, record.baseUnit);
  // numeric(12,3): la ENTRADA guarda la cantidad en unidad base; si no cabe
  // (p. ej. 999 999 999 kg × 1000), la transacción fallaría con 500 y se
  // rechaza antes con el campo que la provocó (refs #6).
  assertStorableBaseQuantity(quantityBase, "quantity");
  // BR-05: el costo se persiste redondeado a los 6 decimales de la columna
  // numeric(14,6) para que memoria y BD guarden lo mismo; si el redondeo diera
  // 0.000000 la compra se rechaza con la regla citada (refs #6).
  const unitCostBase = serializeStoredUnitCost(
    calculateUnitCostBase({
      quantity: input.quantity,
      unit: input.unit,
      totalPrice: input.totalPrice,
      baseUnit: record.baseUnit,
    }),
  );
  const purchasedAt = new Date(input.purchasedAt);
  if (Number.isNaN(purchasedAt.getTime())) {
    throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
      { path: "purchasedAt", message: "Debe ser una fecha de calendario válida." },
    ]);
  }

  const purchase = await repo.createPurchase({
    ingredientId,
    purchasedAt,
    quantity: input.quantity,
    unit: input.unit,
    totalPrice: input.totalPrice,
    unitCostBase,
    quantityBase: quantityBase.toString(),
    supplier: input.supplier ?? null,
    createdById: actorId,
  });

  // Punto de extensión (events.ts): los platos que usan el ingrediente informan
  // su costo recalculado (BR-15); las alertas (BR-22, BR-23) las llena `alertas`.
  const outcome = await events?.onPurchaseRegistered?.({ ingredientId, purchaseId: purchase.id });

  return {
    purchase: toPurchaseDto(purchase),
    ingredient: await ingredientState(repo, record),
    affectedDishes: [...(outcome?.affectedDishes ?? [])],
    alertsTriggered: [...(outcome?.alertsTriggered ?? [])],
  };
}
