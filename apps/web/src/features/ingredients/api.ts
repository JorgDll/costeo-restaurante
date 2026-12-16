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

/** Cliente de los endpoints de ingredientes y compras (docs/API.md, S1). */

const MAX_PAGE_SIZE = 100;

/**
 * Todos los ingredientes (la API pagina de 100 en 100 y ordena por nombre).
 * La búsqueda y los filtros se hacen en el cliente: un restaurante maneja
 * decenas de ingredientes, no miles.
 */
export async function listAllIngredients(signal?: AbortSignal): Promise<IngredientDto[]> {
  const all: IngredientDto[] = [];
  let page = 1;
  for (;;) {
    const res = await apiGet<Paginated<IngredientDto>>(
      `/ingredients?page=${page}&pageSize=${MAX_PAGE_SIZE}`,
      signal,
    );
    all.push(...res.data);
    if (all.length >= res.total || res.data.length === 0) return all;
    page += 1;
  }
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
