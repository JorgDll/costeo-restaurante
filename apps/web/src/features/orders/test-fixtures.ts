import { INVOICE_LEGEND, type InvoiceDto, type OrderDto, type OrderLineDto } from "@costeo/shared";

/** Órdenes y facturas ficticias para las pruebas de pantallas (BR-46). */

export const ROPA_VIEJA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const SANCOCHO_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

export function line(overrides: Partial<OrderLineDto> = {}): OrderLineDto {
  return {
    id: "l-ropa",
    dishId: ROPA_VIEJA_ID,
    name: "Ropa vieja",
    portions: 2,
    status: "TOMADA",
    unitPrice: null,
    unitCost: null,
    sentToKitchenAt: null,
    lossReason: null,
    lossNote: null,
    ...overrides,
  };
}

export function cooking(overrides: Partial<OrderLineDto> = {}): OrderLineDto {
  return line({
    status: "EN_COCINA",
    unitPrice: "7.50",
    unitCost: "2.71",
    sentToKitchenAt: "2026-12-10T18:05:00.000Z",
    ...overrides,
  });
}

export function order(overrides: Partial<OrderDto> = {}): OrderDto {
  return {
    number: 1043,
    tableLabel: "Mesa 4",
    status: "ABIERTA",
    openedAt: "2026-12-10T18:00:00.000Z",
    closedAt: null,
    invoiceNumber: null,
    lines: [line()],
    ...overrides,
  };
}

export function invoice(overrides: Partial<InvoiceDto> = {}): InvoiceDto {
  return {
    number: 877,
    orderNumber: 1043,
    tableLabel: "Mesa 4",
    issuedAt: "2026-12-10T18:30:00.000Z",
    status: "EMITIDA",
    lines: [
      {
        orderLineId: "l-ropa",
        dishId: ROPA_VIEJA_ID,
        name: "Ropa vieja",
        portions: 2,
        unitPrice: "7.50",
        unitCost: "2.71",
        lineSubtotal: "15.00",
      },
    ],
    subtotal: "15.00",
    taxRatePct: "0.00",
    taxExempt: true,
    taxAmount: "0.00",
    total: "15.00",
    legend: INVOICE_LEGEND,
    voidReason: null,
    voidedAt: null,
    ...overrides,
  };
}

/** Respuesta paginada de una lista. */
export function paged<T>(data: T[]) {
  return { data, page: 1, pageSize: 100, total: data.length };
}
