import type { PrismaClient } from "../../../generated/prisma/client";

/**
 * Lecturas de los reportes (S4). Solo lectura: ni ventas ni compras se
 * modifican desde aquí. Los servicios dependen de esta interfaz, no de Prisma:
 * las pruebas inyectan una en memoria (`test/helpers/memory-reports.ts`).
 */

/** Línea de una factura EMITIDA (las anuladas no aparecen, BR-38). Decimales como string (BR-02). */
export interface SoldLineRecord {
  invoiceNumber: number;
  issuedAt: Date;
  dishId: string;
  dishName: string;
  portions: number;
  lineSubtotal: string;
  lineCost: string;
}

export interface ReportRepository {
  /** Líneas de facturas `EMITIDA` con `issuedAt` en `[start, end)`. */
  soldLines(range: { start: Date; end: Date }): Promise<SoldLineRecord[]>;
  /** Σ del precio de las compras con `purchasedAt` entre dos días (ambos incluidos); "0" si no hay. */
  purchasesTotal(from: Date, to: Date): Promise<string>;
}

export function createPrismaReportRepository(getClient: () => PrismaClient): ReportRepository {
  return {
    async soldLines({ start, end }) {
      const rows = await getClient().invoiceLine.findMany({
        where: { invoice: { status: "EMITIDA", issuedAt: { gte: start, lt: end } } },
        select: {
          invoiceNumber: true,
          dishId: true,
          portions: true,
          lineSubtotal: true,
          lineCost: true,
          dish: { select: { name: true } },
          invoice: { select: { issuedAt: true } },
        },
        orderBy: [{ invoiceNumber: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });
      return rows.map((row) => ({
        invoiceNumber: row.invoiceNumber,
        issuedAt: row.invoice.issuedAt,
        dishId: row.dishId,
        dishName: row.dish.name,
        portions: row.portions,
        lineSubtotal: row.lineSubtotal.toString(),
        lineCost: row.lineCost.toString(),
      }));
    },

    async purchasesTotal(from, to) {
      const sum = await getClient().purchase.aggregate({
        _sum: { totalPrice: true },
        where: { purchasedAt: { gte: from, lte: to } },
      });
      return sum._sum.totalPrice?.toString() ?? "0";
    },
  };
}
