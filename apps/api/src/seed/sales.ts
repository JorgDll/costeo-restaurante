import type { OrderDto } from "@costeo/shared";
import { todayIso } from "../lib/clock";
import {
  cancelLine,
  createOrder,
  issueInvoice,
  markLineLost,
  type OrderServiceDeps,
  sendToKitchen,
  voidInvoice,
} from "../modules/orders/service";

/**
 * Ventas ficticias de la demo (BR-46): órdenes, facturas, anulaciones y
 * pérdidas del mes anterior y del mes en curso, para que el dashboard no
 * arranque vacío. Pasa por los **mismos servicios** que la API (paso a cocina
 * con su SALIDA_PREPARACION, facturación, anulación), solo con el reloj fijado
 * en el momento de cada venta, así el inventario y los valores congelados
 * (BR-35) quedan coherentes. Es determinista: sin azar, la misma fecha da las
 * mismas ventas.
 *
 * Idempotente: solo corre sobre una base **sin órdenes** (una base con
 * órdenes, sembradas o reales, no se toca).
 */

/** Platos de la demo que se venden: activos y con costo completo (sin el pulpo, que no se repone, ni el arroz negro, con costo incompleto). */
export const DEMO_SALES_MENU = [
  "Patatas bravas",
  "Pan con tomate",
  "Croquetas de jamón ibérico (6 u)",
  "Camarones al ajillo",
  "Calamares a la andaluza",
  "Tortilla española de patata y cebolla",
  "Ensalada de la casa con quinoa y vinagreta de miel y mostaza",
  "Ceviche de corvina",
  "Pechuga de pollo al vino blanco y laurel",
  "Filete de res 220 g",
  "Rigatoni con chorizo ibérico y crema de manchego",
] as const;

const MS_PER_DAY = 86_400_000;
/** Panamá es UTC−5 todo el año. */
const PANAMA_OFFSET_HOURS = 5;
const MAX_LINES_PER_ORDER = 3;
/** Una taberna con servicio de almuerzo y cena: unas 14 a 20 órdenes al día. */
const MIN_ORDERS_PER_DAY = 14;
const MAX_ORDERS_PER_DAY = 20;
const MAX_PORTIONS_PER_LINE = 4;

export interface DemoSalesSummary {
  orders: number;
  invoices: number;
  voided: number;
  lostLines: number;
  cancelledLines: number;
  /** Órdenes dejadas abiertas hoy para la vista de cocina. */
  openOrders: number;
}

export interface DemoSalesOptions {
  /** Quien firma las órdenes, las salidas de inventario y las facturas (el ADMIN). */
  actorId: string;
  now?: () => Date;
}

type SalesDeps = Omit<OrderServiceDeps, "clock">;

/** Generador pseudoaleatorio determinista (mulberry32). */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Días `AAAA-MM-DD` desde el primero del mes anterior hasta ayer (días de Panamá). */
export function demoSalesDays(now: Date): string[] {
  const today = todayIso(now);
  const [year = 0, month = 1] = today.split("-").map(Number);
  const start = Date.UTC(month === 1 ? year - 1 : year, month === 1 ? 11 : month - 2, 1);
  const end = Date.parse(`${today}T00:00:00.000Z`);
  const days: string[] = [];
  for (let t = start; t < end; t += MS_PER_DAY) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

/** Mediodía de Panamá más `minutes`, como instante UTC. */
function saleInstant(day: string, minutes: number): Date {
  return new Date(
    Date.parse(`${day}T00:00:00.000Z`) + (12 + PANAMA_OFFSET_HOURS) * 3_600_000 + minutes * 60_000,
  );
}

export async function seedDemoSales(
  deps: SalesDeps,
  dishIds: ReadonlyMap<string, string>,
  options: DemoSalesOptions,
): Promise<DemoSalesSummary> {
  const summary: DemoSalesSummary = {
    orders: 0,
    invoices: 0,
    voided: 0,
    lostLines: 0,
    cancelledLines: 0,
    openOrders: 0,
  };
  if ((await deps.orders.list({}, { skip: 0, take: 1 })).total > 0) return summary;
  const menu = DEMO_SALES_MENU.flatMap((name) => {
    const id = dishIds.get(name);
    return id === undefined ? [] : [id];
  });
  if (menu.length === 0) return summary;

  const now = (options.now ?? (() => new Date()))();
  const viewer = "ADMIN" as const;
  let counter = 0;

  /** Ciclo de una orden con el reloj en `at`: tomar, cocina y el desenlace según el contador. */
  async function sell(at: Date, random: () => number, outcome: "billed" | "taken" | "kitchen") {
    counter += 1;
    const sellDeps: OrderServiceDeps = { ...deps, clock: () => at };
    const lineCount = 1 + Math.floor(random() * MAX_LINES_PER_ORDER);
    const picked = new Set<string>();
    while (picked.size < Math.min(lineCount, menu.length)) {
      picked.add(menu[Math.floor(random() * menu.length)] as string);
    }
    const lines = [...picked].map((dishId) => ({
      dishId,
      portions: 1 + Math.floor(random() * MAX_PORTIONS_PER_LINE),
    }));
    const cancelOne = counter % 23 === 3;
    const order = await createOrder(sellDeps, viewer, options.actorId, {
      tableLabel: `Mesa ${1 + (counter % 12)}`,
      lines: cancelOne
        ? [...lines, { dishId: menu[counter % menu.length] as string, portions: 1 }]
        : lines,
    });
    summary.orders += 1;
    let current: OrderDto = order;
    if (cancelOne) {
      const extra = order.lines[order.lines.length - 1];
      if (extra !== undefined) {
        current = await cancelLine(sellDeps, viewer, order.number, extra.id);
        summary.cancelledLines += 1;
      }
    }
    if (outcome === "taken") return;
    await sendToKitchen(sellDeps, viewer, options.actorId, order.number, {});
    if (outcome === "kitchen") return;
    // Una línea perdida (cliente que se fue) solo si queda otra para facturar.
    if (counter % 17 === 5 && lines.length > 1) {
      const lost = current.lines[0];
      if (lost !== undefined) {
        await markLineLost(sellDeps, viewer, order.number, lost.id, { reason: "CLIENTE_SE_FUE" });
        summary.lostLines += 1;
      }
    }
    const invoice = await issueInvoice(sellDeps, options.actorId, order.number);
    summary.invoices += 1;
    if (counter % 29 === 7) {
      await voidInvoice(sellDeps, invoice.number, "Error de captura (demo)");
      summary.voided += 1;
    }
  }

  for (const day of demoSalesDays(now)) {
    // Los lunes el local descansa (igual que las jornadas del personal).
    if (new Date(`${day}T00:00:00.000Z`).getUTCDay() === 1) continue;
    const random = rng(Number(day.replaceAll("-", "")));
    const orders =
      MIN_ORDERS_PER_DAY + Math.floor(random() * (MAX_ORDERS_PER_DAY - MIN_ORDERS_PER_DAY + 1));
    for (let index = 0; index < orders; index += 1) {
      await sell(saleInstant(day, index * 20), random, "billed");
    }
  }

  // Hoy: una orden tomada y otra ya en cocina, para que las vistas de órdenes y cocina tengan qué mostrar.
  const random = rng(Number(todayIso(now).replaceAll("-", "")));
  await sell(now, random, "taken");
  await sell(now, random, "kitchen");
  summary.openOrders = 2;
  return summary;
}
