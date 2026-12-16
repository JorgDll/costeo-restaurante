import {
  type AffectedDishDto,
  canSeeSalePricing,
  type DishCreateInput,
  type DishDetailDto,
  type DishDto,
  type DishListQuery,
  type DishUpdateInput,
  isPositiveDecimalString,
  type Paginated,
  type RecipeReplaceInput,
  type Role,
  redactSalePricing,
} from "@costeo/shared";
import {
  assertBaseUnit,
  calculateDishPricing,
  type Decimal,
  type DishPricingResult,
  serializeBaseUnitCost,
  serializeMoney,
  serializePercentage,
  serializeQuantity,
  serializeStoredPercentage,
} from "../../domain/costing";
import { ApiError } from "../../middleware/errors";
import type { IngredientRecord, IngredientRepository } from "../ingredients/repository";
import type { SettingsRepository } from "../settings/repository";
import type { DishRecord } from "./repository";
import {
  DishNameTakenError,
  DishNotFoundError,
  type DishRepository,
  RecipeInactiveIngredientsError,
  type RecipeLineData,
} from "./repository";

/**
 * Platos y recetas. El costo nunca se guarda: se calcula aquí, en cada
 * consulta, con la receta y los precios vigentes de sus ingredientes (BR-14).
 * Las reglas de cálculo viven en `domain/costing`; este servicio lee los
 * datos, valida los que dependen de la BD y arma la respuesta según el rol.
 */

export interface DishServiceDeps {
  dishes: DishRepository;
  ingredients: IngredientRepository;
  settings: SettingsRepository;
}

const NOT_FOUND = "No existe el plato.";
const NAME_TAKEN = "Ya existe un plato con ese nombre.";
const INVALID_REQUEST = "Hay datos inválidos en la solicitud.";
// BR-16: el precio de venta sin impuesto es mayor que 0.
const SALE_PRICE_POSITIVE = "Debe ser mayor que 0 (BR-16).";
// BR-12: un plato sin ingredientes no puede activarse para la venta.
const CANNOT_ACTIVATE = "Un plato sin ingredientes no puede activarse para la venta.";
// BR-45: un ingrediente desactivado no entra en recetas nuevas.
const INACTIVE_INGREDIENTS =
  "La receta incluye ingredientes desactivados: reactívalos antes de agregarlos.";

/**
 * El precio lo envía el cliente: Zod ya lo exige, pero el servicio lo
 * re-valida por si otro llamador no pasó por el esquema (como el tope de
 * `numeric(12,3)` en ingredientes).
 */
function assertPositiveSalePrice(salePrice: string): void {
  if (!isPositiveDecimalString(salePrice)) {
    throw new ApiError(400, "VALIDATION_ERROR", INVALID_REQUEST, [
      { path: "salePrice", message: SALE_PRICE_POSITIVE },
    ]);
  }
}

/** Precios y configuración vigentes, leídos una sola vez para un grupo de platos. */
interface PricingContext {
  /** Costo vigente por ingrediente (BR-06); los que no tienen precio no aparecen (BR-08). */
  readonly unitCosts: ReadonlyMap<string, string>;
  readonly minMarginPct: string;
}

interface PricedDish {
  readonly dish: DishRecord;
  readonly pricing: DishPricingResult;
  readonly minMarginPct: string;
}

/**
 * Una sola consulta de costos vigentes para todas las recetas del grupo: el
 * número de lecturas no crece con las líneas ni con los platos (sin N+1, O1).
 */
async function pricingContext(
  deps: DishServiceDeps,
  dishes: readonly DishRecord[],
): Promise<PricingContext> {
  const ingredientIds = [
    ...new Set(dishes.flatMap((dish) => dish.recipe.map((line) => line.ingredientId))),
  ];
  const [unitCosts, settings] = await Promise.all([
    deps.ingredients.currentUnitCosts(ingredientIds),
    deps.settings.get(),
  ]);
  return { unitCosts, minMarginPct: settings.minMarginPct };
}

/** Costo, margen y precio sugerido con los precios vigentes (BR-13, BR-14, BR-17, BR-19). */
function priceDish(dish: DishRecord, context: PricingContext): PricedDish {
  return {
    dish,
    minMarginPct: context.minMarginPct,
    pricing: calculateDishPricing({
      salePrice: dish.salePrice,
      minMarginPct: context.minMarginPct,
      lines: dish.recipe.map((line) => ({
        ingredientId: line.ingredientId,
        ingredientName: line.ingredient.name,
        netQuantityBase: line.netQuantityBase,
        // BR-08: sin ningún precio registrado no hay costo; null nunca equivale a $0.
        unitCostBase: context.unitCosts.get(line.ingredientId) ?? null,
        wastePct: line.ingredient.wastePct,
      })),
    }),
  };
}

function serializeOptionalMoney(value: Decimal | null): string | null {
  return value === null ? null : serializeMoney(value);
}

function costFields(pricing: DishPricingResult): Pick<DishDto, "costStatus" | "cost"> {
  return { costStatus: pricing.costStatus, cost: serializeOptionalMoney(pricing.cost) };
}

/** El plato sin el desglose (para la lista). */
function toDishDto({ dish, pricing, minMarginPct }: PricedDish): DishDto {
  return {
    id: dish.id,
    name: dish.name,
    category: dish.category,
    active: dish.active,
    createdAt: dish.createdAt.toISOString(),
    updatedAt: dish.updatedAt.toISOString(),
    ...costFields(pricing),
    missing: pricing.missing.map((missing) => ({
      ingredientId: missing.ingredientId,
      name: missing.name,
    })),
    salePrice: dish.salePrice,
    grossProfit: serializeOptionalMoney(pricing.grossProfit),
    margin: pricing.marginPct === null ? null : serializePercentage(pricing.marginPct),
    suggestedPrice: serializeOptionalMoney(pricing.suggestedPrice),
    minMargin: serializePercentage(minMarginPct),
    belowMinMargin: pricing.belowMinMargin,
  };
}

/** El plato con el desglose del costo por línea (O1). */
function toDishDetailDto(priced: PricedDish): DishDetailDto {
  const { dish, pricing } = priced;
  return {
    ...toDishDto(priced),
    // El motor conserva el orden de la receta: la línea i del costo es la línea i de la receta.
    lines: dish.recipe.flatMap((line, index) => {
      const cost = pricing.lines[index];
      if (cost === undefined) return [];
      return [
        {
          ingredientId: line.ingredientId,
          name: line.ingredient.name,
          netQuantity: serializeQuantity(line.netQuantityBase),
          baseUnit: line.ingredient.baseUnit,
          unitCost: cost.unitCostBase === null ? null : serializeBaseUnitCost(cost.unitCostBase),
          wastePct: serializeStoredPercentage(line.ingredient.wastePct),
          wasteOrigin: line.ingredient.wasteOrigin,
          effectiveUnitCost:
            cost.effectiveUnitCost === null ? null : serializeBaseUnitCost(cost.effectiveUnitCost),
          lineCost: serializeOptionalMoney(cost.lineCost),
        },
      ];
    }),
  };
}

/**
 * BR-42 / AC-AUTH-04: quien no puede leer `sale_pricing` (INVENTARIO) recibe
 * el plato con su costo, pero sin precio de venta, margen, ganancia, precio
 * sugerido ni las banderas que derivan del margen.
 */
function forViewer<T extends object>(viewer: Role, dto: T): T {
  return redactSalePricing(viewer, dto);
}

async function detailOf(
  deps: DishServiceDeps,
  viewer: Role,
  dish: DishRecord,
): Promise<DishDetailDto> {
  return forViewer(viewer, toDishDetailDto(priceDish(dish, await pricingContext(deps, [dish]))));
}

/** Sin margen (costo incompleto) va al final en ambos sentidos; los empates conservan el orden por nombre. */
function compareByMargin(direction: 1 | -1) {
  return (a: PricedDish, b: PricedDish): number => {
    const marginA = a.pricing.marginPct;
    const marginB = b.pricing.marginPct;
    if (marginA === null || marginB === null) {
      if (marginA === marginB) return 0;
      return marginA === null ? 1 : -1;
    }
    return marginA.comparedTo(marginB) * direction;
  };
}

/** GET /dishes — paginada, con costo y margen derivados (AC-S1-10). */
export async function listDishes(
  deps: DishServiceDeps,
  viewer: Role,
  query: DishListQuery,
): Promise<Paginated<DishDto>> {
  const dishes = await deps.dishes.list({
    ...(query.q === undefined ? {} : { q: query.q }),
    ...(query.active === undefined ? {} : { active: query.active === "true" }),
  });
  const { sort, page, pageSize } = query;
  // BR-42: el margen solo lo ve quien lee `sale_pricing`; ordenar por él
  // delataría su orden, así que para los demás roles la lista va por nombre.
  const byMargin = sort === "margin:asc" || sort === "margin:desc";
  const byNameDesc = sort === "name:desc";

  let data: DishDto[];
  if (byMargin && canSeeSalePricing(viewer)) {
    // El margen no se guarda (BR-14): se calcula para todos y se ordena aquí.
    const context = await pricingContext(deps, dishes);
    const ordered = dishes
      .map((dish) => priceDish(dish, context))
      .sort(compareByMargin(sort === "margin:asc" ? 1 : -1));
    data = ordered
      .slice((page - 1) * pageSize, page * pageSize)
      .map((priced) => forViewer(viewer, toDishDto(priced)));
  } else {
    const ordered = byNameDesc ? [...dishes].reverse() : dishes;
    const pageDishes = ordered.slice((page - 1) * pageSize, page * pageSize);
    const context = await pricingContext(deps, pageDishes);
    data = pageDishes.map((dish) => forViewer(viewer, toDishDto(priceDish(dish, context))));
  }
  return { data, page, pageSize, total: dishes.length };
}

/** GET /dishes/:id — detalle con el desglose por línea (O1). */
export async function getDish(
  deps: DishServiceDeps,
  viewer: Role,
  id: string,
): Promise<DishDetailDto> {
  const dish = await deps.dishes.findById(id);
  if (dish === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return detailOf(deps, viewer, dish);
}

/** POST /dishes — nace inactivo hasta tener receta (BR-12). */
export async function createDish(
  deps: DishServiceDeps,
  viewer: Role,
  input: DishCreateInput,
): Promise<DishDetailDto> {
  assertPositiveSalePrice(input.salePrice);
  let dish: DishRecord;
  try {
    dish = await deps.dishes.create({
      name: input.name,
      category: input.category,
      // La columna es numeric(12,2): se guarda con la precisión con la que se lee.
      salePrice: serializeMoney(input.salePrice),
      active: false,
    });
  } catch (error) {
    if (error instanceof DishNameTakenError) throw new ApiError(409, "CONFLICT", NAME_TAKEN);
    throw error;
  }
  return detailOf(deps, viewer, dish);
}

/** PATCH /dishes/:id — editar nombre, categoría o precio, o activar y desactivar (BR-45). */
export async function updateDish(
  deps: DishServiceDeps,
  viewer: Role,
  id: string,
  input: DishUpdateInput,
): Promise<DishDetailDto> {
  const current = await deps.dishes.findById(id);
  if (current === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  if (input.salePrice !== undefined) assertPositiveSalePrice(input.salePrice);
  // BR-12: solo se activa para la venta un plato que ya tiene ingredientes.
  if (input.active === true && current.recipe.length === 0) {
    throw new ApiError(422, "BUSINESS_RULE", CANNOT_ACTIVATE, [
      {
        rule: "BR-12",
        message: "Agrega al menos un ingrediente a la receta antes de activar el plato.",
      },
    ]);
  }

  let updated: DishRecord | null;
  try {
    updated = await deps.dishes.update(id, {
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.category === undefined ? {} : { category: input.category }),
      ...(input.salePrice === undefined ? {} : { salePrice: serializeMoney(input.salePrice) }),
      ...(input.active === undefined ? {} : { active: input.active }),
    });
  } catch (error) {
    if (error instanceof DishNameTakenError) throw new ApiError(409, "CONFLICT", NAME_TAKEN);
    throw error;
  }
  if (updated === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return detailOf(deps, viewer, updated);
}

/**
 * PUT /dishes/:id/recipe — reemplaza la receta completa. Lo que depende de los
 * datos se valida antes de tocar nada, así que una receta rechazada deja la
 * anterior intacta: los ingredientes deben existir, medir en su unidad base
 * (BR-03) y estar activos (BR-45).
 */
export async function replaceRecipe(
  deps: DishServiceDeps,
  viewer: Role,
  id: string,
  input: RecipeReplaceInput,
): Promise<DishDetailDto> {
  const dish = await deps.dishes.findById(id);
  if (dish === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);

  const found = await deps.ingredients.findByIds(input.lines.map((line) => line.ingredientId));
  const ingredientById = new Map<string, IngredientRecord>();
  for (const ingredient of found) ingredientById.set(ingredient.id, ingredient);
  const resolved = input.lines.map((line, index) => ({
    line,
    index,
    ingredient: ingredientById.get(line.ingredientId),
  }));

  const unknown = resolved.filter((entry) => entry.ingredient === undefined);
  if (unknown.length > 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      INVALID_REQUEST,
      unknown.map((entry) => ({
        path: `lines.${entry.index}.ingredientId`,
        message: "No existe el ingrediente.",
      })),
    );
  }
  const known = resolved.filter(
    (entry): entry is typeof entry & { ingredient: IngredientRecord } =>
      entry.ingredient !== undefined,
  );
  for (const { line, ingredient } of known) assertBaseUnit(line.unit, ingredient.baseUnit);

  const inactive = known.filter((entry) => !entry.ingredient.active);
  if (inactive.length > 0) {
    throw new ApiError(
      409,
      "CONFLICT",
      INACTIVE_INGREDIENTS,
      inactive.map((entry) => ({
        path: `lines.${entry.index}.ingredientId`,
        message: `«${entry.ingredient.name}» está desactivado (BR-45).`,
      })),
    );
  }

  const lines: RecipeLineData[] = known.map(({ line }) => ({
    ingredientId: line.ingredientId,
    // La columna es numeric(12,3): la cantidad se guarda como se va a leer.
    netQuantityBase: serializeQuantity(line.quantity),
  }));
  let updated: DishRecord | null;
  try {
    updated = await deps.dishes.replaceRecipe(id, lines);
  } catch (error) {
    // El plato dejó de existir entre la lectura y la transacción.
    if (error instanceof DishNotFoundError) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
    // Un ingrediente se desactivó entre la validación y la transacción (BR-45).
    if (error instanceof RecipeInactiveIngredientsError) {
      const inactiveIds = new Set(error.ingredientIds);
      throw new ApiError(
        409,
        "CONFLICT",
        INACTIVE_INGREDIENTS,
        known
          .filter((entry) => inactiveIds.has(entry.line.ingredientId))
          .map((entry) => ({
            path: `lines.${entry.index}.ingredientId`,
            message: `«${entry.ingredient.name}» está desactivado (BR-45).`,
          })),
      );
    }
    throw error;
  }
  if (updated === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return detailOf(deps, viewer, updated);
}

/**
 * Platos **activos** que usan el ingrediente, con su costo recalculado con
 * los precios vigentes (BR-15). Los informa `IngredientEvents` al registrar
 * una compra o al cambiar la merma; las alertas de margen los reevalúa la
 * tarea `alertas`.
 */
export async function affectedDishesOf(
  deps: DishServiceDeps,
  ingredientId: string,
): Promise<AffectedDishDto[]> {
  const dishes = await deps.dishes.list({ active: true, usesIngredientId: ingredientId });
  const context = await pricingContext(deps, dishes);
  return dishes.map((dish) => {
    const priced = priceDish(dish, context);
    return { id: dish.id, name: dish.name, ...costFields(priced.pricing) };
  });
}

/** Margen vigente de un plato frente al mínimo configurado, para evaluar su alerta (BR-22). */
export interface DishMargin {
  readonly dish: DishRecord;
  /** Margen en % (BR-17); `null` si el costo está incompleto (BR-08). */
  readonly marginPct: Decimal | null;
  readonly minMarginPct: string;
}

/**
 * Margen de varios platos con los precios vigentes, en una sola lectura de
 * costos. Lo usa `alertas` tras un cambio de precio, receta o configuración.
 */
export async function dishMarginsOf(
  deps: DishServiceDeps,
  dishes: readonly DishRecord[],
): Promise<DishMargin[]> {
  if (dishes.length === 0) return [];
  const context = await pricingContext(deps, dishes);
  return dishes.map((dish) => {
    const priced = priceDish(dish, context);
    return { dish, marginPct: priced.pricing.marginPct, minMarginPct: priced.minMarginPct };
  });
}
