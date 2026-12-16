import type { DishDetailDto, DishDto, IngredientDto, PurchaseDto } from "@costeo/shared";

/** Datos ficticios para las pruebas de S1 (BR-46). */

export function ingredient(overrides: Partial<IngredientDto> = {}): IngredientDto {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Carne de res",
    category: "Carnes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wastePct: "10.00",
    wasteOrigin: "REFERENCIA",
    wasteReferenceKey: "res-guisar",
    minStock: "2000.000",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    currentUnitCost: "0.0095",
    effectiveUnitCost: "0.0106",
    stock: "5000.000",
    missingPrice: false,
    belowMinStock: false,
    ...overrides,
  };
}

export const carne = ingredient();
export const cebolla = ingredient({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Cebolla",
  category: "Verduras",
  wastePct: "12.00",
  wasteReferenceKey: "cebolla",
  currentUnitCost: "0.0012",
  effectiveUnitCost: "0.0014",
  stock: "800.000",
  minStock: "1000.000",
  belowMinStock: true,
});
export const culantro = ingredient({
  id: "33333333-3333-4333-8333-333333333333",
  name: "Culantro",
  category: "Verduras",
  wastePct: "0.00",
  wasteOrigin: "SIN_DEFINIR",
  wasteReferenceKey: null,
  currentUnitCost: null,
  effectiveUnitCost: null,
  stock: "0.000",
  minStock: "0.000",
  missingPrice: true,
});

export function page<T>(data: T[]) {
  return { data, page: 1, pageSize: 100, total: data.length };
}

export const purchase: PurchaseDto = {
  id: "p1",
  ingredientId: carne.id,
  purchasedAt: "2026-12-08",
  quantity: "5.000",
  unit: "KG",
  totalPrice: "47.50",
  unitCostBase: "0.0095",
  supplier: "Mercado de Abastos",
  createdAt: "2026-12-08T10:00:00.000Z",
};

export function dish(overrides: Partial<DishDto> = {}): DishDto {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Ropa vieja",
    category: "Platos fuertes",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    costStatus: "COMPLETO",
    cost: "3.42",
    missing: [],
    salePrice: "7.50",
    grossProfit: "4.08",
    margin: "54.4",
    suggestedPrice: "4.89",
    minMargin: "30.0",
    belowMinMargin: false,
    ...overrides,
  };
}

export const bistec = dish({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "Bistec encebollado",
  cost: "3.54",
  salePrice: "4.25",
  grossProfit: "0.71",
  margin: "16.7",
  suggestedPrice: "5.06",
  belowMinMargin: true,
});

export const sancocho = dish({
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  name: "Sancocho",
  category: "Sopas",
  costStatus: "INCOMPLETO",
  cost: null,
  grossProfit: null,
  margin: null,
  suggestedPrice: null,
  missing: [{ ingredientId: culantro.id, name: "Culantro" }],
});

export function dishDetail(overrides: Partial<DishDetailDto> = {}): DishDetailDto {
  return {
    ...dish(),
    lines: [
      {
        ingredientId: carne.id,
        name: "Carne de res",
        netQuantity: "250.000",
        baseUnit: "G",
        unitCost: "0.0095",
        wastePct: "10.00",
        wasteOrigin: "REFERENCIA",
        effectiveUnitCost: "0.0106",
        lineCost: "2.64",
      },
      {
        ingredientId: cebolla.id,
        name: "Cebolla",
        netQuantity: "60.000",
        baseUnit: "G",
        unitCost: "0.0012",
        wastePct: "12.00",
        wasteOrigin: "REFERENCIA",
        effectiveUnitCost: "0.0014",
        lineCost: "0.08",
      },
    ],
    cost: "2.72",
    grossProfit: "4.78",
    margin: "63.7",
    suggestedPrice: "3.89",
    ...overrides,
  };
}

/** Lo que la API devuelve a INVENTARIO: sin precio ni margen (BR-42, AC-AUTH-04). */
export function withoutPricing<T extends object>(value: T): T {
  const copy = { ...(value as Record<string, unknown>) };
  for (const field of [
    "salePrice",
    "suggestedPrice",
    "margin",
    "grossProfit",
    "belowMinMargin",
    "minMargin",
  ]) {
    delete copy[field];
  }
  return copy as T;
}
