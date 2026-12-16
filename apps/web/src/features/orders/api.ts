import type {
  InvoiceDto,
  InvoiceStatus,
  InvoiceSummaryDto,
  KitchenSendDto,
  ManualLossReason,
  OrderDto,
  OrderLineInput,
  OrderStatus,
  Paginated,
} from "@costeo/shared";
import { apiGet, apiSend } from "../../lib/api";
import { fetchAllPages, MAX_PAGE_SIZE } from "../../lib/pagination";
import { type Dish, hasPricing, listDishes, type PricedDish } from "../dishes/api";

/** Cliente de los endpoints de órdenes, cocina y facturas (docs/API.md, S4). */

/** Filas por página en las listas con historial (órdenes y facturas). */
export const LIST_PAGE_SIZE = 50;

function pageQuery(status: string | undefined, page: number): URLSearchParams {
  const params = new URLSearchParams({ page: String(page), pageSize: String(LIST_PAGE_SIZE) });
  if (status) params.set("status", status);
  return params;
}

/** Una página de órdenes, de la más reciente a la más antigua. Sin estado, todas. */
export function listOrders(
  status: OrderStatus | undefined,
  page: number,
  signal?: AbortSignal,
): Promise<Paginated<OrderDto>> {
  return apiGet<Paginated<OrderDto>>(`/orders?${pageQuery(status, page)}`, signal);
}

/**
 * Todas las órdenes abiertas, para la cocina. Son las del servicio en curso
 * (decenas, no el historial): se piden completas, con el tope defensivo de
 * `fetchAllPages`.
 */
export function listOpenOrders(signal?: AbortSignal): Promise<OrderDto[]> {
  return fetchAllPages<OrderDto>(
    (page) => `/orders?status=ABIERTA&page=${page}&pageSize=${MAX_PAGE_SIZE}`,
    signal,
  );
}

export function getOrder(number: number, signal?: AbortSignal): Promise<OrderDto> {
  return apiGet<OrderDto>(`/orders/${number}`, signal);
}

export function createOrder(tableLabel: string, lines: OrderLineInput[]): Promise<OrderDto> {
  return apiSend<OrderDto>("POST", "/orders", { tableLabel, lines });
}

export function addOrderLines(number: number, lines: OrderLineInput[]): Promise<OrderDto> {
  return apiSend<OrderDto>("POST", `/orders/${number}/lines`, { lines });
}

/** Sin `lineIds` pasan a cocina todas las líneas tomadas. */
export function sendToKitchen(number: number, lineIds?: string[]): Promise<KitchenSendDto> {
  return apiSend<KitchenSendDto>(
    "POST",
    `/orders/${number}/send-to-kitchen`,
    lineIds ? { lineIds } : {},
  );
}

export function cancelLine(number: number, lineId: string): Promise<OrderDto> {
  return apiSend<OrderDto>("POST", `/orders/${number}/lines/${lineId}/cancel`, {});
}

export function markLineLost(
  number: number,
  lineId: string,
  reason: ManualLossReason,
  note?: string,
): Promise<OrderDto> {
  return apiSend<OrderDto>("POST", `/orders/${number}/lines/${lineId}/loss`, {
    reason,
    ...(note ? { note } : {}),
  });
}

export function issueInvoice(orderNumber: number): Promise<InvoiceDto> {
  return apiSend<InvoiceDto>("POST", `/orders/${orderNumber}/invoice`, {});
}

/** Una página de facturas, de la más reciente a la más antigua. */
export function listInvoices(
  status: InvoiceStatus | undefined,
  page: number,
  signal?: AbortSignal,
): Promise<Paginated<InvoiceSummaryDto>> {
  return apiGet<Paginated<InvoiceSummaryDto>>(`/invoices?${pageQuery(status, page)}`, signal);
}

export function getInvoice(number: number, signal?: AbortSignal): Promise<InvoiceDto> {
  return apiGet<InvoiceDto>(`/invoices/${number}`, signal);
}

export function voidInvoice(number: number, reason: string): Promise<InvoiceDto> {
  return apiSend<InvoiceDto>("POST", `/invoices/${number}/void`, { reason });
}

export interface OrderableDishes {
  /** Activos, con costo completo y precio: los que la API acepta (BR-36). */
  orderable: PricedDish[];
  /** Los que no aparecen en el selector, para decir por qué. */
  hidden: Dish[];
}

/** Platos para tomar una orden, por nombre. */
export async function listOrderableDishes(signal?: AbortSignal): Promise<OrderableDishes> {
  const dishes = await listDishes({ sort: "name:asc" }, signal);
  const orderable: PricedDish[] = [];
  const hidden: Dish[] = [];
  for (const dish of dishes) {
    const complete = dish.costStatus === "COMPLETO" && dish.cost !== null;
    if (dish.active && complete && hasPricing(dish)) orderable.push(dish);
    else hidden.push(dish);
  }
  return { orderable, hidden };
}
