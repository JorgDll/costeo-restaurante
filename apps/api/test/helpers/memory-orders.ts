import { randomUUID } from "node:crypto";
import type { InvoiceStatus, OrderStatus } from "@costeo/shared";
import { orderStatusFor } from "../../src/domain/orders/transitions";
import {
  InvoiceAlreadyVoidedError,
  InvoiceNotFoundError,
  type InvoiceRecord,
  LineStatusMismatchError,
  OrderClosedError,
  OrderLineNotFoundError,
  type OrderLineRecord,
  OrderNotFoundError,
  type OrderRecord,
  type OrderRepository,
} from "../../src/modules/orders/repository";

interface MemoryOrder {
  number: number;
  tableLabel: string;
  status: OrderStatus;
  openedAt: Date;
  closedAt: Date | null;
  createdById: string;
}

type MemoryLine = Omit<OrderLineRecord, "dishName">;
type MemoryInvoice = Omit<InvoiceRecord, "tableLabel" | "lines"> & {
  lines: Omit<InvoiceRecord["lines"][number], "dishName">[];
};

/**
 * Repositorio en memoria de órdenes y facturas (docs/TESTS.md, "Sin base de
 * datos"). Cada operación revisa y escribe sin `await` entre medio, así que
 * equivale a la transacción con la orden bloqueada de la versión Prisma.
 * `dishName` resuelve el nombre del plato como lo haría el join de la BD.
 */
export function createMemoryOrderRepository(
  dishName: (dishId: string) => string,
  options: { now?: () => Date } = {},
): OrderRepository & {
  allLines(): MemoryLine[];
  allInvoices(): MemoryInvoice[];
} {
  const now = options.now ?? (() => new Date());
  const orders = new Map<number, MemoryOrder>();
  const lines: MemoryLine[] = [];
  const invoices = new Map<number, MemoryInvoice>();
  let nextOrder = 1000;
  let nextInvoice = 500;

  const linesOf = (number: number) => lines.filter((line) => line.orderNumber === number);

  function toOrder(order: MemoryOrder): OrderRecord {
    const emitted = [...invoices.values()].find(
      (invoice) => invoice.orderNumber === order.number && invoice.status === "EMITIDA",
    );
    return {
      ...order,
      invoiceNumber: emitted?.number ?? null,
      lines: linesOf(order.number).map((line) => ({ ...line, dishName: dishName(line.dishId) })),
    };
  }

  function toInvoice(invoice: MemoryInvoice): InvoiceRecord {
    return {
      ...invoice,
      tableLabel: orders.get(invoice.orderNumber)?.tableLabel ?? "",
      lines: invoice.lines.map((line) => ({ ...line, dishName: dishName(line.dishId) })),
    };
  }

  function refresh(number: number, at: Date) {
    const order = orders.get(number);
    if (order === undefined) return;
    order.status = orderStatusFor(linesOf(number));
    order.closedAt = order.status === "CERRADA" ? at : null;
  }

  function newLines(number: number, input: { dishId: string; portions: number }[], at: Date) {
    for (const [index, line] of input.entries()) {
      lines.push({
        id: randomUUID(),
        orderNumber: number,
        dishId: line.dishId,
        portions: line.portions,
        status: "TOMADA",
        unitPrice: null,
        unitCost: null,
        sentToKitchenAt: null,
        lossReason: null,
        lossNote: null,
        createdAt: new Date(at.getTime() + index),
      });
    }
  }

  function requireLine(number: number, lineId: string): MemoryLine {
    if (!orders.has(number)) throw new OrderNotFoundError();
    const line = lines.find((row) => row.id === lineId && row.orderNumber === number);
    if (line === undefined) throw new OrderLineNotFoundError(lineId);
    return line;
  }

  return {
    allLines: () => lines,
    allInvoices: () => [...invoices.values()],

    async create(data) {
      nextOrder += 1;
      const openedAt = data.openedAt ?? now();
      const order: MemoryOrder = {
        number: nextOrder,
        tableLabel: data.tableLabel,
        status: "ABIERTA",
        openedAt,
        closedAt: null,
        createdById: data.createdById,
      };
      orders.set(order.number, order);
      newLines(order.number, data.lines, openedAt);
      return toOrder(order);
    },

    async findByNumber(number) {
      const order = orders.get(number);
      return order === undefined ? null : toOrder(order);
    },

    async list(filter, { skip, take }) {
      const matching = [...orders.values()]
        .filter((order) => filter.status === undefined || order.status === filter.status)
        .sort((a, b) => b.number - a.number);
      return { items: matching.slice(skip, skip + take).map(toOrder), total: matching.length };
    },

    async addLines(number, input, at) {
      const order = orders.get(number);
      if (order === undefined) throw new OrderNotFoundError();
      if (order.status === "CERRADA") throw new OrderClosedError();
      newLines(number, input, at);
      return toOrder(order);
    },

    async markInKitchen(_tx, number, frozen, at) {
      const targets = frozen.map((values) => ({
        values,
        line: requireLine(number, values.lineId),
      }));
      for (const { line } of targets) {
        if (line.status !== "TOMADA") {
          throw new LineStatusMismatchError(line.id, line.status, "TOMADA");
        }
      }
      for (const { values, line } of targets) {
        line.status = "EN_COCINA";
        line.unitPrice = values.unitPrice;
        line.unitCost = values.unitCost;
        line.sentToKitchenAt = at;
      }
    },

    async changeLine(number, lineId, change, at) {
      const line = requireLine(number, lineId);
      if (line.status !== change.from) {
        throw new LineStatusMismatchError(lineId, line.status, change.from);
      }
      line.status = change.to;
      if (change.to === "PERDIDA") {
        line.lossReason = change.lossReason;
        line.lossNote = change.lossNote;
      }
      refresh(number, at);
      return toOrder(orders.get(number) as MemoryOrder);
    },

    async issueInvoice(number, build, createdById, at) {
      if (!orders.has(number)) throw new OrderNotFoundError();
      const draft = build(
        linesOf(number).map((line) => ({ ...line, dishName: dishName(line.dishId) })),
      );
      nextInvoice += 1;
      const invoice: MemoryInvoice = {
        number: nextInvoice,
        orderNumber: number,
        issuedAt: at,
        subtotal: draft.subtotal,
        taxRatePct: draft.taxRatePct,
        taxAmount: draft.taxAmount,
        total: draft.total,
        status: "EMITIDA",
        voidReason: null,
        voidedAt: null,
        createdById,
        lines: draft.lines.map((line) => ({ id: randomUUID(), ...line })),
      };
      invoices.set(invoice.number, invoice);
      for (const billed of draft.lines) {
        const line = lines.find((row) => row.id === billed.orderLineId);
        if (line !== undefined) line.status = "FACTURADA";
      }
      refresh(number, at);
      return toInvoice(invoice);
    },

    async findInvoice(number) {
      const invoice = invoices.get(number);
      return invoice === undefined ? null : toInvoice(invoice);
    },

    async listInvoices(filter, { skip, take }) {
      const matching = [...invoices.values()]
        .filter(
          (invoice) =>
            (filter.status === undefined || invoice.status === filter.status) &&
            (filter.start === undefined || invoice.issuedAt >= filter.start) &&
            (filter.end === undefined || invoice.issuedAt < filter.end),
        )
        .sort((a, b) => b.number - a.number);
      return { items: matching.slice(skip, skip + take).map(toInvoice), total: matching.length };
    },

    async voidInvoice(number, reason, at) {
      const invoice = invoices.get(number);
      if (invoice === undefined) throw new InvoiceNotFoundError();
      if (invoice.status === ("ANULADA" satisfies InvoiceStatus)) {
        throw new InvoiceAlreadyVoidedError();
      }
      invoice.status = "ANULADA";
      invoice.voidReason = reason;
      invoice.voidedAt = at;
      for (const billed of invoice.lines) {
        const line = lines.find((row) => row.id === billed.orderLineId);
        if (line?.status === "FACTURADA") {
          line.status = "PERDIDA";
          line.lossReason = "FACTURA_ANULADA";
          line.lossNote = reason;
        }
      }
      return toInvoice(invoice);
    },

    async lostLines({ start, end }) {
      return lines
        .filter(
          (line) =>
            line.status === "PERDIDA" &&
            line.sentToKitchenAt !== null &&
            line.sentToKitchenAt >= start &&
            line.sentToKitchenAt < end,
        )
        .map((line) => ({
          dishId: line.dishId,
          dishName: dishName(line.dishId),
          lossReason: line.lossReason ?? "OTRO",
          portions: line.portions,
          unitCost: line.unitCost ?? "0",
        }));
    },
  };
}
