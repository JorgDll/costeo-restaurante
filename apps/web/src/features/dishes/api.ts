import type {
  DishCreateInput,
  DishDetailDto,
  DishDto,
  DishSort,
  DishUpdateInput,
  Paginated,
  RecipeLineInput,
  SALE_PRICING_FIELDS,
} from "@costeo/shared";
import { apiGet, apiSend } from "../../lib/api";

/** Cliente de los endpoints de platos y recetas (docs/API.md, S1). */

type PricingField = (typeof SALE_PRICING_FIELDS)[number];

/**
 * El plato como llega al cliente: los campos de precio y margen pueden faltar,
 * porque la API se los quita a INVENTARIO (BR-42, AC-AUTH-04). La interfaz
 * degrada según estén o no, nunca muestra un hueco.
 */
export type Dish = Omit<DishDto, PricingField> & Partial<Pick<DishDto, PricingField>>;
export type DishDetail = Omit<DishDetailDto, PricingField> &
  Partial<Pick<DishDetailDto, PricingField>>;

/** Plato con los campos de precio presentes (ADMIN). */
export type PricedDish<T extends Dish = Dish> = T & Pick<DishDto, PricingField>;

export function hasPricing<T extends Dish>(dish: T): dish is PricedDish<T> {
  return typeof dish.salePrice === "string" && typeof dish.minMargin === "string";
}

export async function listDishes(
  params: { sort: DishSort; q?: string },
  signal?: AbortSignal,
): Promise<Paginated<Dish>> {
  const search = new URLSearchParams({ page: "1", pageSize: "100", sort: params.sort });
  if (params.q?.trim()) search.set("q", params.q.trim());
  return apiGet<Paginated<Dish>>(`/dishes?${search}`, signal);
}

export function getDish(id: string, signal?: AbortSignal): Promise<DishDetail> {
  return apiGet<DishDetail>(`/dishes/${id}`, signal);
}

export function createDish(input: DishCreateInput): Promise<DishDetail> {
  return apiSend<DishDetail>("POST", "/dishes", input);
}

export function updateDish(id: string, input: DishUpdateInput): Promise<DishDetail> {
  return apiSend<DishDetail>("PATCH", `/dishes/${id}`, input);
}

export function replaceRecipe(id: string, lines: RecipeLineInput[]): Promise<DishDetail> {
  return apiSend<DishDetail>("PUT", `/dishes/${id}/recipe`, { lines });
}
