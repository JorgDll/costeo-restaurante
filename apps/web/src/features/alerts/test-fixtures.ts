import type { AlertDto, Paginated } from "@costeo/shared";

/** Alertas ficticias para las pruebas de pantallas (BR-46). */
export function alertDto(overrides: Partial<AlertDto> = {}): AlertDto {
  return {
    id: "a-1",
    type: "STOCK_BAJO",
    status: "ACTIVA",
    dishId: null,
    ingredientId: "i-camaron",
    targetName: "Camarón",
    message: "El stock de «Camarón» es 500.000 G, igual o por debajo del mínimo de 500.000 G.",
    observedValue: "500.000",
    threshold: "500.000",
    triggeredAt: "2026-12-10T15:00:00.000Z",
    resolvedAt: null,
    emailSent: true,
    ...overrides,
  };
}

export function marginAlert(overrides: Partial<AlertDto> = {}): AlertDto {
  return alertDto({
    id: "a-2",
    type: "MARGEN_BAJO",
    dishId: "d-corvina",
    ingredientId: null,
    targetName: "Corvina frita",
    message: "El margen de «Corvina frita» es 20.6 %, por debajo del mínimo de 30.0 %.",
    observedValue: "20.6",
    threshold: "30.0",
    ...overrides,
  });
}

export function alertPage(data: AlertDto[], page = 1, total = data.length): Paginated<AlertDto> {
  return { data, page, pageSize: 20, total };
}
