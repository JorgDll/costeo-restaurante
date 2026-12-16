import type { InventoryItemDto, InventoryListDto, MovementDto } from "@costeo/shared";

/** Datos ficticios del inventario para las pruebas de pantallas (BR-46). */

export function inventoryItem(overrides: Partial<InventoryItemDto> = {}): InventoryItemDto {
  return {
    ingredientId: "11111111-1111-4111-8111-111111111111",
    name: "Carne de res",
    category: "Carnes",
    baseUnit: "G",
    active: true,
    stock: "5000.000",
    minStock: "2000.000",
    status: "OK",
    ...overrides,
  };
}

/** Respuesta de GET /inventory. `scope` son las filas que cuentan para el resumen (sin filtro de estado). */
export function inventoryList(
  data: InventoryItemDto[],
  scope: InventoryItemDto[] = data,
): InventoryListDto {
  return {
    data,
    page: 1,
    pageSize: 100,
    total: data.length,
    summary: {
      ok: scope.filter((i) => i.status === "OK").length,
      low: scope.filter((i) => i.status === "BAJO").length,
      empty: scope.filter((i) => i.status === "SIN_STOCK").length,
    },
  };
}

export function movement(overrides: Partial<MovementDto> = {}): MovementDto {
  return {
    id: "m1",
    ingredientId: "11111111-1111-4111-8111-111111111111",
    type: "ENTRADA",
    quantityBase: "5000.000",
    balanceAfter: "5000.000",
    reason: "Compra a Mercado de Abastos",
    purchaseId: "p1",
    orderLineId: null,
    createdById: "u1",
    occurredAt: "2026-12-08T15:00:00.000Z",
    ...overrides,
  };
}
