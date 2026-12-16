import type {
  AffectedDishDto,
  IngredientCreateInput,
  IngredientDto,
  IngredientUpdateInput,
  Paginated,
  PurchaseCreateInput,
  PurchaseDto,
  WasteReference,
} from "@costeo/shared";
import { apiDelete, apiGet, apiSend } from "../../lib/api";
import { fetchAllPages, MAX_PAGE_SIZE } from "../../lib/pagination";

/** Cliente de los endpoints de ingredientes y compras (docs/API.md, S1). */

/**
 * Todos los ingredientes (la API pagina de 100 en 100 y ordena por nombre).
 * La búsqueda y los filtros se hacen en el cliente: un restaurante maneja
 * decenas de ingredientes, no miles.
 */
export function listAllIngredients(signal?: AbortSignal): Promise<IngredientDto[]> {
  return fetchAllPages<IngredientDto>(
    (page) => `/ingredients?page=${page}&pageSize=${MAX_PAGE_SIZE}`,
    signal,
  );
}

export function getIngredient(id: string, signal?: AbortSignal): Promise<IngredientDto> {
  return apiGet<IngredientDto>(`/ingredients/${id}`, signal);
}

export function createIngredient(input: IngredientCreateInput): Promise<IngredientDto> {
  return apiSend<IngredientDto>("POST", "/ingredients", input);
}

export interface IngredientUpdateResult extends IngredientDto {
  /** Solo cuando cambió la merma (BR-15). */
  affectedDishes?: AffectedDishDto[];
}

export function updateIngredient(
  id: string,
  input: IngredientUpdateInput,
): Promise<IngredientUpdateResult> {
  return apiSend<IngredientUpdateResult>("PATCH", `/ingredients/${id}`, input);
}

export function deleteIngredient(id: string): Promise<void> {
  return apiDelete(`/ingredients/${id}`);
}

export function listPurchases(
  id: string,
  page: number,
  signal?: AbortSignal,
): Promise<Paginated<PurchaseDto>> {
  return apiGet<Paginated<PurchaseDto>>(
    `/ingredients/${id}/purchases?page=${page}&pageSize=10`,
    signal,
  );
}

export interface PurchaseResult {
  purchase: PurchaseDto;
  ingredient: IngredientDto;
  /** Platos activos que usan el ingrediente, con su costo ya recalculado (BR-15). */
  affectedDishes: AffectedDishDto[];
  alertsTriggered: unknown[];
}

export function registerPurchase(id: string, input: PurchaseCreateInput): Promise<PurchaseResult> {
  return apiSend<PurchaseResult>("POST", `/ingredients/${id}/purchases`, input);
}

export async function listWasteReferences(signal?: AbortSignal): Promise<WasteReference[]> {
  const res = await apiGet<{ data: WasteReference[] }>("/waste-references", signal);
  return res.data;
}
