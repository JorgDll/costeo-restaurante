import { Decimal } from "../../src/domain/costing/decimal";
import type { PurchaseRecord } from "../../src/modules/ingredients/repository";
import type { OrderRepository } from "../../src/modules/orders/repository";
import type { ReportRepository } from "../../src/modules/reports/repository";

/**
 * Lecturas de reportes en memoria sobre los mismos repositorios de órdenes y
 * compras que usa la app (equivale a las consultas de Prisma).
 */
export function createMemoryReportRepository(
  orders: OrderRepository,
  purchases: () => PurchaseRecord[],
): ReportRepository {
  return {
    async soldLines({ start, end }) {
      const { items } = await orders.listInvoices(
        { start, end, status: "EMITIDA" },
        { skip: 0, take: 100_000 },
      );
      return items.flatMap((invoice) =>
        invoice.lines.map((line) => ({
          invoiceNumber: invoice.number,
          issuedAt: invoice.issuedAt,
          dishId: line.dishId,
          dishName: line.dishName,
          portions: line.portions,
          lineSubtotal: line.lineSubtotal,
          lineCost: line.lineCost,
        })),
      );
    },
    async purchasesTotal(from, to) {
      return purchases()
        .filter((purchase) => purchase.purchasedAt >= from && purchase.purchasedAt <= to)
        .reduce((sum, purchase) => sum.plus(purchase.totalPrice), new Decimal(0))
        .toFixed(2);
    },
  };
}
