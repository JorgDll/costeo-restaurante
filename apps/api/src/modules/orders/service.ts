import {
  canSeeSalePricing,
  INVOICE_LEGEND,
  type InvoiceDto,
  type InvoiceListQuery,
  type InvoiceSummaryDto,
  type KitchenSendDto,
  type LineLossInput,
  type LossReportDto,
  type LossReportQuery,
  type OrderAddLinesInput,
  type OrderCreateInput,
  type OrderDto,
  type OrderLineDto,
  type OrderListQuery,
  type Paginated,
  type Role,
  type SendToKitchenInput,
} from "@costeo/shared";
import { Decimal, serializeMoney, serializeStoredPercentage } from "../../domain/costing";
import { calculateInvoiceTotals } from "../../domain/invoicing/totals";
import {
  assertOrderable,
  DishNotOrderableError,
  type OrderableDish,
  planKitchenSend,
} from "../../domain/orders/kitchen";
import { summarizeLosses } from "../../domain/orders/losses";
import { panamaDayRange } from "../../domain/orders/period";
import {
  assertManualLossReason,
  assertTransition,
  lineStatusLabel,
  OrderRuleError,
  selectInvoiceLines,
} from "../../domain/orders/transitions";
import type { Clock } from "../../lib/clock";
import { ApiError } from "../../middleware/errors";
import type { DishRepository } from "../dishes/repository";
import type { IngredientRepository } from "../ingredients/repository";
import type { InventoryEvents } from "../inventory/events";
import type { InventoryRepository, NewMovement } from "../inventory/repository";
import { recordStockMovements } from "../inventory/service";
import type { SettingsRepository } from "../settings/repository";
import {
  InvoiceAlreadyVoidedError,
  type InvoiceDraft,
  InvoiceNotFoundError,
  type InvoiceRecord,
  LineStatusMismatchError,
  OrderClosedError,
  OrderLineNotFoundError,
  type OrderLineRecord,
  OrderNotFoundError,
  type OrderRecord,
  type OrderRepository,
} from "./repository";

/**
 * Órdenes, cocina, facturación simulada y pérdidas (S4). El servicio lee los
 * datos, aplica las reglas del dominio (`domain/orders`, `domain/invoicing`)
 * y delega la escritura atómica en el repositorio; el paso a cocina reutiliza
 * `recordStockMovements` del inventario para la `SALIDA_PREPARACION` (BR-21,
 * BR-21b) en la misma transacción que cambia la línea.
 */
export interface OrderServiceDeps {
  orders: OrderRepository;
  dishes: DishRepository;
  ingredients: IngredientRepository;
  settings: SettingsRepository;
  inventory: InventoryRepository;
  inventoryEvents?: InventoryEvents | undefined;
  clock: Clock;
}

const ORDER_NOT_FOUND = "No existe la orden.";
const LINE_NOT_FOUND = "La línea no existe en esta orden.";
const INVOICE_NOT_FOUND = "No existe la factura.";
const INVALID_REQUEST = "Hay datos inválidos en la solicitud.";
const ORDER_CLOSED = "La orden está cerrada: abre una orden nueva para agregar platos.";
const NOT_ORDERABLE = "Solo se pueden ordenar platos activos con costo completo (BR-36).";

// ---------------------------------------------------------------------------
// Errores → formato de la API
// ---------------------------------------------------------------------------

function ruleError(rule: string, message: string, extra: Record<string, unknown> = {}): ApiError {
  return new ApiError(422, "BUSINESS_RULE", message, [{ rule, message, ...extra }]);
}

const PROBLEM_MESSAGE = {
  NO_EXISTE: "El plato no existe.",
  INACTIVO: "El plato está desactivado.",
  COSTO_INCOMPLETO: "El plato tiene el costo incompleto: falta el precio de algún ingrediente.",
} as const;

/** Traduce los errores del dominio y del repositorio al formato de docs/API.md. */
function translate(error: unknown): never {
  if (error instanceof OrderRuleError) throw ruleError(error.rule, error.message);
  if (error instanceof DishNotOrderableError) {
    throw new ApiError(
      422,
      "BUSINESS_RULE",
      NOT_ORDERABLE,
      error.problems.map((problem) => ({
        rule: "BR-36",
        dishId: problem.dishId,
        dish: problem.name,
        problem: problem.problem,
        missing: problem.missing,
        message: PROBLEM_MESSAGE[problem.problem],
      })),
    );
  }
  if (error instanceof LineStatusMismatchError) {
    // Otra solicitud cambió la línea entre la lectura y la transacción.
    throw ruleError(
      "BR-21a",
      `Otra persona acaba de cambiar la línea: ya está ${lineStatusLabel(error.actual)} (BR-21a).`,
      { lineId: error.lineId },
    );
  }
  if (error instanceof OrderNotFoundError) throw new ApiError(404, "NOT_FOUND", ORDER_NOT_FOUND);
  if (error instanceof OrderLineNotFoundError) throw new ApiError(404, "NOT_FOUND", LINE_NOT_FOUND);
  if (error instanceof OrderClosedError) throw new ApiError(409, "CONFLICT", ORDER_CLOSED);
  if (error instanceof InvoiceNotFoundError) {
    throw new ApiError(404, "NOT_FOUND", INVOICE_NOT_FOUND);
  }
  if (error instanceof InvoiceAlreadyVoidedError) {
    throw ruleError("BR-37", "La factura ya está anulada: no se puede anular dos veces (BR-37).");
  }
  throw error;
}

async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return translate(error);
  }
}

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

const money = (value: string | null) => (value === null ? null : serializeMoney(value));

function toLineDto(line: OrderLineRecord, seesPrice: boolean): OrderLineDto {
  return {
    id: line.id,
    dishId: line.dishId,
    name: line.dishName,
    portions: line.portions,
    status: line.status,
    // AC-AUTH-04: quien no ve precios de venta (INVENTARIO) no recibe el precio.
    ...(seesPrice ? { unitPrice: money(line.unitPrice) } : {}),
    unitCost: money(line.unitCost),
    sentToKitchenAt: line.sentToKitchenAt?.toISOString() ?? null,
    lossReason: line.lossReason,
    lossNote: line.lossNote,
  };
}

function toOrderDto(order: OrderRecord, viewer: Role): OrderDto {
  const seesPrice = canSeeSalePricing(viewer);
  return {
    number: order.number,
    tableLabel: order.tableLabel,
    status: order.status,
    openedAt: order.openedAt.toISOString(),
    closedAt: order.closedAt?.toISOString() ?? null,
    invoiceNumber: order.invoiceNumber,
    lines: order.lines.map((line) => toLineDto(line, seesPrice)),
  };
}

function toInvoiceSummary(invoice: InvoiceRecord): InvoiceSummaryDto {
  return {
    number: invoice.number,
    orderNumber: invoice.orderNumber,
    tableLabel: invoice.tableLabel,
    issuedAt: invoice.issuedAt.toISOString(),
    status: invoice.status,
    subtotal: serializeMoney(invoice.subtotal),
    taxRatePct: serializeStoredPercentage(invoice.taxRatePct),
    taxExempt: new Decimal(invoice.taxRatePct).isZero(),
    taxAmount: serializeMoney(invoice.taxAmount),
    total: serializeMoney(invoice.total),
    legend: INVOICE_LEGEND,
    voidReason: invoice.voidReason,
    voidedAt: invoice.voidedAt?.toISOString() ?? null,
  };
}

function toInvoiceDto(invoice: InvoiceRecord): InvoiceDto {
  return {
    ...toInvoiceSummary(invoice),
    lines: invoice.lines.map((line) => ({
      orderLineId: line.orderLineId,
      dishId: line.dishId,
      name: line.dishName,
      portions: line.portions,
      unitPrice: serializeMoney(line.unitPrice),
      unitCost: serializeMoney(line.unitCost),
      lineSubtotal: serializeMoney(line.lineSubtotal),
    })),
  };
}

// ---------------------------------------------------------------------------
// Lectura de platos para BR-36 y el congelado (BR-35)
// ---------------------------------------------------------------------------

/** Platos y costos vigentes de los ids pedidos, con una sola consulta de costos (sin N+1). */
async function loadDishes(
  deps: OrderServiceDeps,
  dishIds: readonly string[],
): Promise<{ dishes: Map<string, OrderableDish>; unitCosts: Map<string, string> }> {
  const found = await Promise.all([...new Set(dishIds)].map((id) => deps.dishes.findById(id)));
  const dishes = new Map<string, OrderableDish>();
  for (const dish of found) {
    if (dish === null) continue;
    dishes.set(dish.id, {
      id: dish.id,
      name: dish.name,
      active: dish.active,
      salePrice: dish.salePrice,
      recipe: dish.recipe.map((line) => ({
        ingredientId: line.ingredientId,
        ingredientName: line.ingredient.name,
        netQuantityBase: line.netQuantityBase,
        wastePct: line.ingredient.wastePct,
      })),
    });
  }
  const ingredientIds = [...dishes.values()].flatMap((dish) =>
    dish.recipe.map((line) => line.ingredientId),
  );
  const unitCosts = new Map(await deps.ingredients.currentUnitCosts(ingredientIds));
  return { dishes, unitCosts };
}

/**
 * BR-36 al tomar o ampliar una orden: un plato inexistente es un dato
 * inválido (400 con el campo); uno inactivo o con costo incompleto, 422.
 */
async function assertLinesOrderable(
  deps: OrderServiceDeps,
  lines: readonly { dishId: string }[],
): Promise<void> {
  const { dishes, unitCosts } = await loadDishes(
    deps,
    lines.map((line) => line.dishId),
  );
  const missing = lines.flatMap((line, index) =>
    dishes.has(line.dishId)
      ? []
      : [{ path: `lines.${index}.dishId`, message: "No existe el plato." }],
  );
  if (missing.length > 0) throw new ApiError(400, "VALIDATION_ERROR", INVALID_REQUEST, missing);
  await guard(async () =>
    assertOrderable(
      lines.map((line) => line.dishId),
      dishes,
      unitCosts,
    ),
  );
}

async function requireOrder(deps: OrderServiceDeps, number: number): Promise<OrderRecord> {
  const order = await deps.orders.findByNumber(number);
  if (order === null) throw new ApiError(404, "NOT_FOUND", ORDER_NOT_FOUND);
  return order;
}

function requireLine(order: OrderRecord, lineId: string): OrderLineRecord {
  const line = order.lines.find((candidate) => candidate.id === lineId);
  if (line === undefined) throw new ApiError(404, "NOT_FOUND", LINE_NOT_FOUND);
  return line;
}

// ---------------------------------------------------------------------------
// Órdenes
// ---------------------------------------------------------------------------

/** GET /orders */
export async function listOrders(
  deps: OrderServiceDeps,
  viewer: Role,
  query: OrderListQuery,
): Promise<Paginated<OrderDto>> {
  const { items, total } = await deps.orders.list(
    { status: query.status },
    { skip: (query.page - 1) * query.pageSize, take: query.pageSize },
  );
  return {
    data: items.map((order) => toOrderDto(order, viewer)),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

/** GET /orders/:number */
export async function getOrder(
  deps: OrderServiceDeps,
  viewer: Role,
  number: number,
): Promise<OrderDto> {
  return toOrderDto(await requireOrder(deps, number), viewer);
}

/** POST /orders — las líneas nacen `TOMADA` y no mueven inventario (BR-21, BR-36). */
export async function createOrder(
  deps: OrderServiceDeps,
  viewer: Role,
  actorId: string,
  input: OrderCreateInput,
): Promise<OrderDto> {
  await assertLinesOrderable(deps, input.lines);
  const order = await deps.orders.create({
    tableLabel: input.tableLabel,
    createdById: actorId,
    lines: input.lines,
    openedAt: deps.clock(),
  });
  return toOrderDto(order, viewer);
}

/** POST /orders/:number/lines */
export async function addOrderLines(
  deps: OrderServiceDeps,
  viewer: Role,
  number: number,
  input: OrderAddLinesInput,
): Promise<OrderDto> {
  const order = await requireOrder(deps, number);
  if (order.status === "CERRADA") throw new ApiError(409, "CONFLICT", ORDER_CLOSED);
  await assertLinesOrderable(deps, input.lines);
  return toOrderDto(
    await guard(() => deps.orders.addLines(number, input.lines, deps.clock())),
    viewer,
  );
}

/**
 * POST /orders/:number/send-to-kitchen (BR-21, BR-21b, BR-35, BR-36).
 *
 * Congela precio y costo vigentes y crea la `SALIDA_PREPARACION` por consumo
 * bruto de cada línea, **todo en una transacción**: si un ingrediente no
 * alcanza responde `422` `BR-21b` y ninguna línea cambia.
 */
export async function sendToKitchen(
  deps: OrderServiceDeps,
  viewer: Role,
  actorId: string,
  number: number,
  input: SendToKitchenInput,
): Promise<KitchenSendDto> {
  const order = await requireOrder(deps, number);
  let targets: OrderLineRecord[];
  if (input.lineIds === undefined) {
    targets = order.lines.filter((line) => line.status === "TOMADA");
    if (targets.length === 0) {
      throw ruleError("BR-21a", "La orden no tiene líneas tomadas por enviar a cocina (BR-21a).");
    }
  } else {
    targets = [...new Set(input.lineIds)].map((lineId) => requireLine(order, lineId));
    await guard(async () => {
      for (const line of targets) assertTransition(line.status, "EN_COCINA");
    });
  }

  const { dishes, unitCosts } = await loadDishes(
    deps,
    targets.map((line) => line.dishId),
  );
  const plan = await guard(async () =>
    planKitchenSend(
      targets.map((line) => ({ lineId: line.id, dishId: line.dishId, portions: line.portions })),
      dishes,
      unitCosts,
    ),
  );
  const entries: NewMovement[] = plan.consumption.map((entry) => ({
    ingredientId: entry.ingredientId,
    type: "SALIDA_PREPARACION",
    quantityBase: entry.quantityBase,
    reason: `Orden #${number} · ${entry.dishName}`,
    orderLineId: entry.lineId,
    createdById: actorId,
  }));
  const at = deps.clock();
  const result = await guard(() =>
    recordStockMovements({ inventory: deps.inventory, events: deps.inventoryEvents }, entries, {
      // Una receta activa puede tener un ingrediente ya desactivado: lo que
      // está en stock se sigue pudiendo cocinar (BR-45 solo frena compras).
      requireActive: false,
      withinTransaction: (tx) => deps.orders.markInKitchen(tx, number, plan.frozen, at),
    }),
  );
  return {
    ...toOrderDto(await requireOrder(deps, number), viewer),
    alertsTriggered: result.alertsTriggered,
  };
}

/** POST /orders/:number/lines/:lineId/cancel — solo desde `TOMADA` (BR-21a). */
export async function cancelLine(
  deps: OrderServiceDeps,
  viewer: Role,
  number: number,
  lineId: string,
): Promise<OrderDto> {
  const line = requireLine(await requireOrder(deps, number), lineId);
  await guard(async () => assertTransition(line.status, "CANCELADA"));
  const order = await guard(() =>
    deps.orders.changeLine(number, lineId, { from: "TOMADA", to: "CANCELADA" }, deps.clock()),
  );
  return toOrderDto(order, viewer);
}

/** POST /orders/:number/lines/:lineId/loss — solo desde `EN_COCINA`, con motivo (BR-21a). */
export async function markLineLost(
  deps: OrderServiceDeps,
  viewer: Role,
  number: number,
  lineId: string,
  input: LineLossInput,
): Promise<OrderDto> {
  const line = requireLine(await requireOrder(deps, number), lineId);
  const reason = await guard(async () => {
    assertTransition(line.status, "PERDIDA");
    return assertManualLossReason(input.reason);
  });
  const note = input.note?.trim() ?? "";
  const order = await guard(() =>
    deps.orders.changeLine(
      number,
      lineId,
      { from: "EN_COCINA", to: "PERDIDA", lossReason: reason, lossNote: note === "" ? null : note },
      deps.clock(),
    ),
  );
  return toOrderDto(order, viewer);
}

// ---------------------------------------------------------------------------
// Facturación simulada
// ---------------------------------------------------------------------------

/**
 * POST /orders/:number/invoice (BR-34, BR-35). Copia el precio y el costo
 * congelados de las líneas `EN_COCINA`, aplica el impuesto según
 * `sellsAlcohol` y guarda la tasa aplicada. No mueve inventario (BR-21).
 */
export async function issueInvoice(
  deps: OrderServiceDeps,
  actorId: string,
  number: number,
): Promise<InvoiceDto> {
  const settings = await deps.settings.get();
  const build = (lines: readonly OrderLineRecord[]): InvoiceDraft => {
    const billable = selectInvoiceLines(lines).map((line) => ({
      line,
      // El CHECK `order_lines_frozen_not_null` garantiza los valores en EN_COCINA.
      unitPrice: line.unitPrice ?? "",
      unitCost: line.unitCost ?? "",
    }));
    const totals = calculateInvoiceTotals(
      billable.map(({ line, unitPrice, unitCost }) => ({
        portions: line.portions,
        unitPrice,
        unitCost,
      })),
      settings,
    );
    return {
      lines: billable.map(({ line, unitPrice, unitCost }, index) => ({
        orderLineId: line.id,
        dishId: line.dishId,
        portions: line.portions,
        unitPrice,
        unitCost,
        lineSubtotal: (totals.lines[index]?.lineSubtotal ?? new Decimal(0)).toFixed(2),
        // numeric(14,6): el costo congelado ya tiene 6 decimales; × porciones es exacto.
        lineCost: (totals.lines[index]?.lineCost ?? new Decimal(0)).toFixed(6),
      })),
      subtotal: totals.subtotal.toFixed(2),
      taxRatePct: totals.taxRatePct.toFixed(2),
      taxAmount: totals.taxAmount.toFixed(2),
      total: totals.total.toFixed(2),
    };
  };
  const invoice = await guard(() => deps.orders.issueInvoice(number, build, actorId, deps.clock()));
  return toInvoiceDto(invoice);
}

/** GET /invoices */
export async function listInvoices(
  deps: OrderServiceDeps,
  query: InvoiceListQuery,
): Promise<Paginated<InvoiceSummaryDto>> {
  const start = query.from === undefined ? undefined : panamaDayRange(query.from, query.from).start;
  const end = query.to === undefined ? undefined : panamaDayRange(query.to, query.to).end;
  const { items, total } = await deps.orders.listInvoices(
    {
      ...(start === undefined ? {} : { start }),
      ...(end === undefined ? {} : { end }),
      status: query.status,
    },
    { skip: (query.page - 1) * query.pageSize, take: query.pageSize },
  );
  return { data: items.map(toInvoiceSummary), page: query.page, pageSize: query.pageSize, total };
}

/** GET /invoices/:number */
export async function getInvoice(deps: OrderServiceDeps, number: number): Promise<InvoiceDto> {
  const invoice = await deps.orders.findInvoice(number);
  if (invoice === null) throw new ApiError(404, "NOT_FOUND", INVOICE_NOT_FOUND);
  return toInvoiceDto(invoice);
}

/**
 * POST /invoices/:number/void (BR-37): no se borra ni se edita, se anula con
 * motivo. No devuelve inventario; sus líneas pasan a `PERDIDA`
 * (`FACTURA_ANULADA`) y la factura sale de los reportes de ventas.
 */
export async function voidInvoice(
  deps: OrderServiceDeps,
  number: number,
  reason: string,
): Promise<InvoiceDto> {
  return toInvoiceDto(await guard(() => deps.orders.voidInvoice(number, reason, deps.clock())));
}

// ---------------------------------------------------------------------------
// Pérdidas (BR-38b)
// ---------------------------------------------------------------------------

/** GET /reports/losses — por motivo y por plato; aparte del costo operativo (BR-32). */
export async function lossReport(
  deps: OrderServiceDeps,
  query: LossReportQuery,
): Promise<LossReportDto> {
  const lines = await deps.orders.lostLines(panamaDayRange(query.from, query.to));
  const summary = summarizeLosses(
    lines.map((line) => ({
      dishId: line.dishId,
      dishName: line.dishName,
      reason: line.lossReason,
      portions: line.portions,
      unitCost: line.unitCost,
    })),
  );
  return {
    from: query.from,
    to: query.to,
    portions: summary.portions,
    total: serializeMoney(summary.total),
    byReason: summary.byReason.map((group) => ({
      reason: group.key,
      portions: group.portions,
      cost: serializeMoney(group.cost),
    })),
    byDish: summary.byDish.map((group) => ({
      dishId: group.key.dishId,
      name: group.key.name,
      portions: group.portions,
      cost: serializeMoney(group.cost),
    })),
  };
}
