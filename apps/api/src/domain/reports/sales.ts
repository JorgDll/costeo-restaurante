import { Decimal, type DecimalInput, nonNegativeDecimal } from "../costing/decimal";

/**
 * Ventas del periodo a partir de las líneas de facturas EMITIDAS (BR-38: las
 * anuladas no cuentan, y el repositorio ya las excluye). Ingreso sin impuesto,
 * costo congelado al pasar a cocina (BR-35), ganancia = ingreso − costo y
 * margen % = ganancia / ingreso. Todo en decimal exacto (BR-02); funciones puras.
 */

const HUNDRED = new Decimal(100);
const ZERO = new Decimal(0);

/** Panamá es UTC−5 todo el año (igual que `period.ts`). */
const PANAMA_OFFSET_MS = 5 * 3_600_000;

/** Día de calendario de Panamá ("AAAA-MM-DD") de un instante. */
export function panamaDay(instant: Date): string {
  return new Date(instant.getTime() - PANAMA_OFFSET_MS).toISOString().slice(0, 10);
}

export interface SoldLine {
  readonly invoiceNumber: number;
  /** Día de Panamá de la emisión. */
  readonly day: string;
  readonly dishId: string;
  readonly dishName: string;
  readonly portions: number;
  /** Σ de la línea sin impuesto (porciones × precio congelado). */
  readonly lineSubtotal: DecimalInput;
  /** Σ de la línea al costo congelado (porciones × costo congelado). */
  readonly lineCost: DecimalInput;
}

export interface SalesTotals {
  readonly portions: number;
  readonly revenue: Decimal;
  readonly cost: Decimal;
  readonly profit: Decimal;
  /** `null` si el ingreso es 0. */
  readonly marginPct: Decimal | null;
}

export interface DishSales extends SalesTotals {
  readonly dishId: string;
  readonly name: string;
}

export interface ProfitabilitySummary extends SalesTotals {
  readonly invoices: number;
  /** Todos los platos, de mayor a menor ganancia total (BR-39); empate por nombre. */
  readonly dishes: readonly DishSales[];
}

function totalsOf(portions: number, revenue: Decimal, cost: Decimal): SalesTotals {
  const profit = revenue.minus(cost);
  return {
    portions,
    revenue,
    cost,
    profit,
    marginPct: revenue.isZero() ? null : profit.dividedBy(revenue).times(HUNDRED),
  };
}

/** Rentabilidad por plato y total del periodo (BR-38, BR-39). */
export function summarizeProfitability(lines: readonly SoldLine[]): ProfitabilitySummary {
  const byDish = new Map<
    string,
    { name: string; portions: number; revenue: Decimal; cost: Decimal }
  >();
  const invoices = new Set<number>();
  let portions = 0;
  let revenue = ZERO;
  let cost = ZERO;
  for (const line of lines) {
    const lineRevenue = nonNegativeDecimal(line.lineSubtotal, "lineSubtotal", "BR-02");
    const lineCost = nonNegativeDecimal(line.lineCost, "lineCost", "BR-02");
    invoices.add(line.invoiceNumber);
    portions += line.portions;
    revenue = revenue.plus(lineRevenue);
    cost = cost.plus(lineCost);
    const dish = byDish.get(line.dishId) ?? {
      name: line.dishName,
      portions: 0,
      revenue: ZERO,
      cost: ZERO,
    };
    byDish.set(line.dishId, {
      name: dish.name,
      portions: dish.portions + line.portions,
      revenue: dish.revenue.plus(lineRevenue),
      cost: dish.cost.plus(lineCost),
    });
  }
  const dishes = [...byDish.entries()]
    .map(([dishId, dish]) => ({
      dishId,
      name: dish.name,
      ...totalsOf(dish.portions, dish.revenue, dish.cost),
    }))
    .sort((a, b) => b.profit.comparedTo(a.profit) || a.name.localeCompare(b.name, "es"));
  return { invoices: invoices.size, ...totalsOf(portions, revenue, cost), dishes };
}

/** "Más rentables" (los primeros) y "menos rentables" (los últimos, del peor hacia arriba), BR-39. */
export function rankDishes(
  dishes: readonly DishSales[],
  limit: number,
): { mostProfitable: DishSales[]; leastProfitable: DishSales[] } {
  const size = Math.max(0, Math.floor(limit));
  const mostProfitable = dishes.slice(0, size);
  // Con pocos platos no se repite ninguno en los dos extremos.
  const rest = dishes.slice(mostProfitable.length);
  return {
    mostProfitable,
    leastProfitable: size === 0 ? [] : rest.slice(-size).reverse(),
  };
}

export interface SalesDay {
  readonly day: string;
  readonly revenue: Decimal;
  readonly cost: Decimal;
  readonly profit: Decimal;
}

/** Un punto por cada día de `days` (incluso sin ventas), para la gráfica del mes. */
export function salesByDay(lines: readonly SoldLine[], days: readonly string[]): SalesDay[] {
  const totals = new Map<string, { revenue: Decimal; cost: Decimal }>(
    days.map((day) => [day, { revenue: ZERO, cost: ZERO }]),
  );
  for (const line of lines) {
    const bucket = totals.get(line.day);
    if (bucket === undefined) continue;
    bucket.revenue = bucket.revenue.plus(
      nonNegativeDecimal(line.lineSubtotal, "lineSubtotal", "BR-02"),
    );
    bucket.cost = bucket.cost.plus(nonNegativeDecimal(line.lineCost, "lineCost", "BR-02"));
  }
  return days.map((day) => {
    const bucket = totals.get(day) ?? { revenue: ZERO, cost: ZERO };
    return { day, ...bucket, profit: bucket.revenue.minus(bucket.cost) };
  });
}

/** Ingredientes consumidos (BR-32): Σ porciones × costo congelado de las ventas = Σ `lineCost`. */
export function ingredientsConsumed(lines: readonly SoldLine[]): Decimal {
  return lines.reduce(
    (sum, line) => sum.plus(nonNegativeDecimal(line.lineCost, "lineCost", "BR-02")),
    ZERO,
  );
}
