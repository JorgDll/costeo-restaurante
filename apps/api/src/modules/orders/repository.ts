import type { InvoiceStatus, LossReason, OrderLineStatus, OrderStatus } from "@costeo/shared";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import type { FrozenLineValues } from "../../domain/orders/kitchen";
import { orderStatusFor } from "../../domain/orders/transitions";
import type { TransactionContext } from "../inventory/repository";

/**
 * Órdenes, líneas, facturas y pérdidas (S4). Los servicios dependen de esta
 * interfaz, no de Prisma: las pruebas inyectan una en memoria
 * (`test/helpers/memory-orders.ts`). Las reglas (BR-21a, BR-34 a BR-37) las
 * decide el dominio; el repositorio garantiza que se cumplan **dentro de la
 * transacción**: bloquea la fila de la orden (`SELECT … FOR UPDATE`) antes de
 * leer y cambiar sus líneas, así dos solicitudes sobre la misma orden nunca
 * se pisan.
 */

/** Línea de orden con los decimales como string (BR-02). */
export interface OrderLineRecord {
  id: string;
  orderNumber: number;
  dishId: string;
  dishName: string;
  portions: number;
  status: OrderLineStatus;
  unitPrice: string | null;
  unitCost: string | null;
  sentToKitchenAt: Date | null;
  lossReason: LossReason | null;
  lossNote: string | null;
  createdAt: Date;
}

export interface OrderRecord {
  number: number;
  tableLabel: string;
  status: OrderStatus;
  openedAt: Date;
  closedAt: Date | null;
  createdById: string;
  /** Factura emitida (no anulada) de la orden, si la hay. */
  invoiceNumber: number | null;
  /** En el orden en que se tomaron. */
  lines: OrderLineRecord[];
}

export interface InvoiceLineRecord {
  id: string;
  orderLineId: string;
  dishId: string;
  dishName: string;
  portions: number;
  unitPrice: string;
  unitCost: string;
  lineSubtotal: string;
  lineCost: string;
}

export interface InvoiceRecord {
  number: number;
  orderNumber: number;
  tableLabel: string;
  issuedAt: Date;
  subtotal: string;
  taxRatePct: string;
  taxAmount: string;
  total: string;
  status: InvoiceStatus;
  voidReason: string | null;
  /** Momento de la anulación (la factura solo se actualiza al anularla). */
  voidedAt: Date | null;
  createdById: string;
  lines: InvoiceLineRecord[];
}

/** Lo que el servicio calcula para emitir la factura (BR-34, BR-35). */
export interface InvoiceDraft {
  lines: {
    orderLineId: string;
    dishId: string;
    portions: number;
    unitPrice: string;
    unitCost: string;
    lineSubtotal: string;
    lineCost: string;
  }[];
  subtotal: string;
  taxRatePct: string;
  taxAmount: string;
  total: string;
}

/** Una línea `PERDIDA` para el reporte de pérdidas (BR-38b). */
export interface LostLineRecord {
  dishId: string;
  dishName: string;
  lossReason: LossReason;
  portions: number;
  unitCost: string;
}

export interface OrderCreateData {
  tableLabel: string;
  createdById: string;
  lines: { dishId: string; portions: number }[];
  /** Por defecto, ahora (la semilla de la demo lo fija en el pasado). */
  openedAt?: Date;
}

/** Cambio de estado de una línea que no congela valores (cancelar o perder). */
export type LineChange =
  | { from: "TOMADA"; to: "CANCELADA" }
  | { from: "EN_COCINA"; to: "PERDIDA"; lossReason: LossReason; lossNote: string | null };

export class OrderNotFoundError extends Error {
  constructor() {
    super("No existe la orden.");
    this.name = "OrderNotFoundError";
  }
}

export class OrderLineNotFoundError extends Error {
  constructor(readonly lineId: string) {
    super("La línea no pertenece a la orden.");
    this.name = "OrderLineNotFoundError";
  }
}

/** La orden ya está cerrada: no admite líneas nuevas. */
export class OrderClosedError extends Error {
  constructor() {
    super("La orden está cerrada.");
    this.name = "OrderClosedError";
  }
}

/**
 * El estado de una línea ya no es el esperado al llegar a la transacción
 * (otra solicitud la cambió entre medio): la capa HTTP lo traduce a 422 BR-21a.
 */
export class LineStatusMismatchError extends Error {
  constructor(
    readonly lineId: string,
    readonly actual: OrderLineStatus,
    readonly expected: OrderLineStatus,
  ) {
    super("El estado de la línea cambió.");
    this.name = "LineStatusMismatchError";
  }
}

export class InvoiceNotFoundError extends Error {
  constructor() {
    super("No existe la factura.");
    this.name = "InvoiceNotFoundError";
  }
}

export class InvoiceAlreadyVoidedError extends Error {
  constructor() {
    super("La factura ya está anulada.");
    this.name = "InvoiceAlreadyVoidedError";
  }
}

export interface OrderRepository {
  create(data: OrderCreateData): Promise<OrderRecord>;
  findByNumber(number: number): Promise<OrderRecord | null>;
  /** Del más reciente al más antiguo. */
  list(
    filter: { status?: OrderStatus | undefined },
    page: { skip: number; take: number },
  ): Promise<{ items: OrderRecord[]; total: number }>;
  /** @throws OrderNotFoundError · OrderClosedError */
  addLines(
    number: number,
    lines: { dishId: string; portions: number }[],
    /** Momento de la toma (reloj del servicio): fija `created_at` de las líneas. */
    at: Date,
  ): Promise<OrderRecord>;
  /**
   * Pasa las líneas a `EN_COCINA` con sus valores congelados (BR-35), dentro
   * de la transacción del inventario (`tx`) que guarda la `SALIDA_PREPARACION`
   * (BR-21). Si alguna línea ya no está `TOMADA`, lanza y se revierte todo.
   *
   * @throws OrderNotFoundError · OrderLineNotFoundError · LineStatusMismatchError
   */
  markInKitchen(
    tx: TransactionContext,
    number: number,
    frozen: readonly FrozenLineValues[],
    at: Date,
  ): Promise<void>;
  /**
   * Cancela o marca como perdida una línea (BR-21a) y cierra la orden si ya
   * no le quedan líneas abiertas.
   *
   * @throws OrderNotFoundError · OrderLineNotFoundError · LineStatusMismatchError
   */
  changeLine(number: number, lineId: string, change: LineChange, at: Date): Promise<OrderRecord>;
  /**
   * Emite la factura de la orden: bloquea la orden, entrega sus líneas a
   * `build` (que decide qué se factura y calcula los totales, o lanza), guarda
   * la factura con sus líneas, pasa esas líneas a `FACTURADA` y cierra la orden.
   *
   * @throws OrderNotFoundError · lo que lance `build`
   */
  issueInvoice(
    number: number,
    build: (lines: readonly OrderLineRecord[]) => InvoiceDraft,
    createdById: string,
    at: Date,
  ): Promise<InvoiceRecord>;
  findInvoice(number: number): Promise<InvoiceRecord | null>;
  /** Del más reciente al más antiguo; `start`/`end` sobre `issuedAt` (`[start, end)`). */
  listInvoices(
    filter: { start?: Date; end?: Date; status?: InvoiceStatus | undefined },
    page: { skip: number; take: number },
  ): Promise<{ items: InvoiceRecord[]; total: number }>;
  /**
   * Anula la factura (BR-37): no toca el inventario y pasa sus líneas a
   * `PERDIDA` con el motivo `FACTURA_ANULADA` y la nota del motivo.
   *
   * @throws InvoiceNotFoundError · InvoiceAlreadyVoidedError
   */
  voidInvoice(number: number, reason: string, at: Date): Promise<InvoiceRecord>;
  /** Líneas `PERDIDA` con `sentToKitchenAt` en `[start, end)` (BR-38b). */
  lostLines(range: { start: Date; end: Date }): Promise<LostLineRecord[]>;
}

// ---------------------------------------------------------------------------
// Implementación sobre Prisma (PostgreSQL)
// ---------------------------------------------------------------------------

type Num = { toString(): string };

const lineInclude = { dish: { select: { name: true } } } as const;
const orderInclude = {
  orderLines: { include: lineInclude, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  invoices: { where: { status: "EMITIDA" }, select: { number: true } },
} as const satisfies Prisma.OrderInclude;
const invoiceInclude = {
  order: { select: { tableLabel: true } },
  invoiceLines: { include: lineInclude, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
} as const satisfies Prisma.InvoiceInclude;

type LineRow = Prisma.OrderLineGetPayload<{ include: typeof lineInclude }>;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

const str = (value: Num | null): string | null => (value === null ? null : value.toString());

function toLineRecord(row: LineRow): OrderLineRecord {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    dishId: row.dishId,
    dishName: row.dish.name,
    portions: row.portions,
    status: row.status,
    unitPrice: str(row.unitPrice),
    unitCost: str(row.unitCost),
    sentToKitchenAt: row.sentToKitchenAt,
    lossReason: row.lossReason,
    lossNote: row.lossNote,
    createdAt: row.createdAt,
  };
}

function toOrderRecord(row: OrderRow): OrderRecord {
  return {
    number: row.number,
    tableLabel: row.tableLabel,
    status: row.status,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    createdById: row.createdById,
    invoiceNumber: row.invoices[0]?.number ?? null,
    lines: row.orderLines.map(toLineRecord),
  };
}

function toInvoiceRecord(row: InvoiceRow): InvoiceRecord {
  return {
    number: row.number,
    orderNumber: row.orderNumber,
    tableLabel: row.order.tableLabel,
    issuedAt: row.issuedAt,
    subtotal: row.subtotal.toString(),
    taxRatePct: row.taxRatePct.toString(),
    taxAmount: row.taxAmount.toString(),
    total: row.total.toString(),
    status: row.status,
    voidReason: row.voidReason,
    voidedAt: row.status === "ANULADA" ? row.updatedAt : null,
    createdById: row.createdById,
    lines: row.invoiceLines.map((line) => ({
      id: line.id,
      orderLineId: line.orderLineId,
      dishId: line.dishId,
      dishName: line.dish.name,
      portions: line.portions,
      unitPrice: line.unitPrice.toString(),
      unitCost: line.unitCost.toString(),
      lineSubtotal: line.lineSubtotal.toString(),
      lineCost: line.lineCost.toString(),
    })),
  };
}

/** Bloquea la fila de la orden hasta el fin de la transacción; `false` si no existe. */
async function lockOrder(tx: Prisma.TransactionClient, number: number): Promise<boolean> {
  const rows = await tx.$queryRaw<{ number: number }[]>`
    SELECT "number" FROM "orders" WHERE "number" = ${number} FOR UPDATE
  `;
  return rows.length > 0;
}

/** Cierra la orden si todas sus líneas son finales (o la reabre si no, por coherencia). */
async function refreshOrderStatus(
  tx: Prisma.TransactionClient,
  number: number,
  at: Date,
): Promise<void> {
  const lines = await tx.orderLine.findMany({
    where: { orderNumber: number },
    select: { status: true },
  });
  const status = orderStatusFor(lines);
  await tx.order.update({
    where: { number },
    data: { status, closedAt: status === "CERRADA" ? at : null },
  });
}

export function createPrismaOrderRepository(getClient: () => PrismaClient): OrderRepository {
  async function find(
    client: PrismaClient | Prisma.TransactionClient,
    number: number,
  ): Promise<OrderRecord | null> {
    const row = await client.order.findUnique({ where: { number }, include: orderInclude });
    return row === null ? null : toOrderRecord(row);
  }

  return {
    async create(data) {
      const row = await getClient().order.create({
        data: {
          tableLabel: data.tableLabel,
          createdById: data.createdById,
          ...(data.openedAt === undefined ? {} : { openedAt: data.openedAt }),
          orderLines: {
            create: data.lines.map((line, index) => ({
              dishId: line.dishId,
              portions: line.portions,
              // `created_at` distinto por línea: conserva el orden en que se tomaron.
              createdAt: new Date((data.openedAt ?? new Date()).getTime() + index),
            })),
          },
        },
        include: orderInclude,
      });
      return toOrderRecord(row);
    },

    findByNumber: (number) => find(getClient(), number),

    async list(filter, { skip, take }) {
      const where = filter.status === undefined ? {} : { status: filter.status };
      const client = getClient();
      const [rows, total] = await Promise.all([
        client.order.findMany({
          where,
          include: orderInclude,
          orderBy: { number: "desc" },
          skip,
          take,
        }),
        client.order.count({ where }),
      ]);
      return { items: rows.map(toOrderRecord), total };
    },

    async addLines(number, lines, at) {
      return getClient().$transaction(async (tx) => {
        if (!(await lockOrder(tx, number))) throw new OrderNotFoundError();
        const order = await tx.order.findUniqueOrThrow({ where: { number } });
        if (order.status === "CERRADA") throw new OrderClosedError();
        const base = at.getTime();
        await tx.orderLine.createMany({
          data: lines.map((line, index) => ({
            orderNumber: number,
            dishId: line.dishId,
            portions: line.portions,
            createdAt: new Date(base + index),
          })),
        });
        return (await find(tx, number)) as OrderRecord;
      });
    },

    async markInKitchen(ctx, number, frozen, at) {
      const tx = ctx.prisma;
      if (tx === undefined) throw new Error("markInKitchen necesita la transacción de Prisma.");
      if (!(await lockOrder(tx, number))) throw new OrderNotFoundError();
      const current = await tx.orderLine.findMany({
        where: { orderNumber: number, id: { in: frozen.map((line) => line.lineId) } },
        select: { id: true, status: true },
      });
      const byId = new Map(current.map((line) => [line.id, line.status]));
      for (const line of frozen) {
        const status = byId.get(line.lineId);
        if (status === undefined) throw new OrderLineNotFoundError(line.lineId);
        if (status !== "TOMADA") throw new LineStatusMismatchError(line.lineId, status, "TOMADA");
      }
      for (const line of frozen) {
        await tx.orderLine.update({
          where: { id: line.lineId },
          data: {
            status: "EN_COCINA",
            unitPrice: line.unitPrice,
            unitCost: line.unitCost,
            sentToKitchenAt: at,
          },
        });
      }
    },

    async changeLine(number, lineId, change, at) {
      return getClient().$transaction(async (tx) => {
        if (!(await lockOrder(tx, number))) throw new OrderNotFoundError();
        const line = await tx.orderLine.findFirst({
          where: { id: lineId, orderNumber: number },
          select: { status: true },
        });
        if (line === null) throw new OrderLineNotFoundError(lineId);
        if (line.status !== change.from) {
          throw new LineStatusMismatchError(lineId, line.status, change.from);
        }
        await tx.orderLine.update({
          where: { id: lineId },
          data:
            change.to === "CANCELADA"
              ? { status: "CANCELADA" }
              : { status: "PERDIDA", lossReason: change.lossReason, lossNote: change.lossNote },
        });
        await refreshOrderStatus(tx, number, at);
        return (await find(tx, number)) as OrderRecord;
      });
    },

    async issueInvoice(number, build, createdById, at) {
      return getClient().$transaction(async (tx) => {
        if (!(await lockOrder(tx, number))) throw new OrderNotFoundError();
        const lines = await tx.orderLine.findMany({
          where: { orderNumber: number },
          include: lineInclude,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        const draft = build(lines.map(toLineRecord));
        const invoice = await tx.invoice.create({
          data: {
            orderNumber: number,
            issuedAt: at,
            subtotal: draft.subtotal,
            taxRatePct: draft.taxRatePct,
            taxAmount: draft.taxAmount,
            total: draft.total,
            createdById,
            invoiceLines: {
              create: draft.lines.map((line, index) => ({
                ...line,
                createdAt: new Date(at.getTime() + index),
              })),
            },
          },
        });
        const billed = draft.lines.map((line) => line.orderLineId);
        const updated = await tx.orderLine.updateMany({
          where: { id: { in: billed }, status: "EN_COCINA" },
          data: { status: "FACTURADA" },
        });
        // El bloqueo de la orden impide que cambien entre la lectura y aquí; si
        // aun así pasara, se revierte todo y se informa como BR-21a.
        if (updated.count !== billed.length) {
          const changed = await tx.orderLine.findFirstOrThrow({
            where: { id: { in: billed }, status: { not: "FACTURADA" } },
            select: { id: true, status: true },
          });
          throw new LineStatusMismatchError(changed.id, changed.status, "EN_COCINA");
        }
        await refreshOrderStatus(tx, number, at);
        const row = await tx.invoice.findUniqueOrThrow({
          where: { number: invoice.number },
          include: invoiceInclude,
        });
        return toInvoiceRecord(row);
      });
    },

    async findInvoice(number) {
      const row = await getClient().invoice.findUnique({
        where: { number },
        include: invoiceInclude,
      });
      return row === null ? null : toInvoiceRecord(row);
    },

    async listInvoices(filter, { skip, take }) {
      const where: Prisma.InvoiceWhereInput = {
        ...(filter.status === undefined ? {} : { status: filter.status }),
        ...(filter.start === undefined && filter.end === undefined
          ? {}
          : {
              issuedAt: {
                ...(filter.start === undefined ? {} : { gte: filter.start }),
                ...(filter.end === undefined ? {} : { lt: filter.end }),
              },
            }),
      };
      const client = getClient();
      const [rows, total] = await Promise.all([
        client.invoice.findMany({
          where,
          include: invoiceInclude,
          orderBy: { number: "desc" },
          skip,
          take,
        }),
        client.invoice.count({ where }),
      ]);
      return { items: rows.map(toInvoiceRecord), total };
    },

    async voidInvoice(number, reason, at) {
      return getClient().$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ status: InvoiceStatus }[]>`
          SELECT "status"::text AS "status" FROM "invoices" WHERE "number" = ${number} FOR UPDATE
        `;
        const current = locked[0];
        if (current === undefined) throw new InvoiceNotFoundError();
        if (current.status === "ANULADA") throw new InvoiceAlreadyVoidedError();
        await tx.invoice.update({
          where: { number },
          data: { status: "ANULADA", voidReason: reason, updatedAt: at },
        });
        const lines = await tx.invoiceLine.findMany({
          where: { invoiceNumber: number },
          select: { orderLineId: true },
        });
        // BR-37: la comida ya salió de cocina; no hay movimiento de inventario.
        await tx.orderLine.updateMany({
          where: { id: { in: lines.map((line) => line.orderLineId) }, status: "FACTURADA" },
          data: { status: "PERDIDA", lossReason: "FACTURA_ANULADA", lossNote: reason },
        });
        const row = await tx.invoice.findUniqueOrThrow({
          where: { number },
          include: invoiceInclude,
        });
        return toInvoiceRecord(row);
      });
    },

    async lostLines({ start, end }) {
      const rows = await getClient().orderLine.findMany({
        where: { status: "PERDIDA", sentToKitchenAt: { gte: start, lt: end } },
        include: lineInclude,
      });
      return rows.map((row) => ({
        dishId: row.dishId,
        dishName: row.dish.name,
        // El CHECK `order_lines_loss_reason_not_null` garantiza motivo en PERDIDA.
        lossReason: row.lossReason as LossReason,
        portions: row.portions,
        unitCost: (row.unitCost as Num).toString(),
      }));
    },
  };
}
