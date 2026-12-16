import type {
  InventoryItemDto,
  InventoryListDto,
  ManualMovementType,
  MovementDto,
  MovementRegistration,
  Paginated,
  PurchaseUnit,
  StockStatus,
} from "@costeo/shared";
import { apiGet, apiSend } from "../../lib/api";

/** Cliente de los endpoints de inventario (docs/API.md, S2). */

const MAX_PAGE_SIZE = 100;

export interface InventorySnapshot {
  items: InventoryItemDto[];
  /** Conteo por estado, sin el filtro de estado (BR-23). */
  summary: InventoryListDto["summary"];
}

/**
 * Todo el stock (la API pagina de 100 en 100 y ordena por nombre). La
 * búsqueda se hace en el cliente (sin tildes): un restaurante maneja decenas
 * de ingredientes, no miles.
 */
export async function listInventory(
  status: StockStatus | undefined,
  signal?: AbortSignal,
): Promise<InventorySnapshot> {
  const items: InventoryItemDto[] = [];
  let summary: InventoryListDto["summary"] = { ok: 0, low: 0, empty: 0 };
  let page = 1;
  for (;;) {
    const params = new URLSearchParams({ page: String(page), pageSize: String(MAX_PAGE_SIZE) });
    if (status) params.set("status", status);
    const res = await apiGet<InventoryListDto>(`/inventory?${params}`, signal);
    items.push(...res.data);
    summary = res.summary;
    if (items.length >= res.total || res.data.length === 0) return { items, summary };
    page += 1;
  }
}

export function listMovements(
  ingredientId: string,
  page: number,
  signal?: AbortSignal,
): Promise<Paginated<MovementDto>> {
  return apiGet<Paginated<MovementDto>>(
    `/inventory/${ingredientId}/movements?page=${page}&pageSize=10`,
    signal,
  );
}

export interface MovementInput {
  ingredientId: string;
  type: ManualMovementType;
  /** Decimal en texto; en un ajuste lleva signo (BR-02). */
  quantity: string;
  unit: PurchaseUnit;
  reason?: string;
}

export function registerMovement(input: MovementInput): Promise<MovementRegistration> {
  return apiSend<MovementRegistration>("POST", "/inventory/movements", input);
}
