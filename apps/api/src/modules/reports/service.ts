import type {
  DashboardDto,
  LossReportDto,
  OperatingCostDto,
  ProfitabilityDishDto,
  ProfitabilityDto,
} from "@costeo/shared";
import {
  Decimal,
  serializeMoney,
  serializePercentage,
  serializeStoredPercentage,
} from "../../domain/costing/decimal";
import { daysInMonth, monthEnd, monthStart } from "../../domain/opex/calendar";
import { summarizeLosses } from "../../domain/orders/losses";
import { panamaDayRange } from "../../domain/orders/period";
import {
  composeOperatingCost,
  type DishSales,
  ingredientsConsumed,
  panamaDay,
  rankDishes,
  type SoldLine,
  salesByDay,
  summarizeProfitability,
} from "../../domain/reports";
import { type Clock, dayToDate, todayIso } from "../../lib/clock";
import type { AlertRepository } from "../alerts/repository";
import type { EmployeeRepository } from "../employees/repository";
import { getPayroll } from "../employees/service";
import type { FixedExpenseRepository } from "../fixed-expenses/repository";
import { listFixedExpenses } from "../fixed-expenses/service";
import type { OrderRepository } from "../orders/repository";
import type { SettingsRepository } from "../settings/repository";
import type { ReportRepository } from "./repository";

export interface ReportServiceDeps {
  reports: ReportRepository;
  employees: EmployeeRepository;
  fixedExpenses: FixedExpenseRepository;
  settings: SettingsRepository;
  orders: OrderRepository;
  alerts: AlertRepository;
  clock: Clock;
}

const DASHBOARD_ALERTS = 5;
const DASHBOARD_RANKING = 5;

export function currentMonth(deps: Pick<ReportServiceDeps, "clock">): string {
  return todayIso(deps.clock()).slice(0, 7);
}

function toSoldLine(record: Awaited<ReturnType<ReportRepository["soldLines"]>>[number]): SoldLine {
  return {
    invoiceNumber: record.invoiceNumber,
    day: panamaDay(record.issuedAt),
    dishId: record.dishId,
    dishName: record.dishName,
    portions: record.portions,
    lineSubtotal: record.lineSubtotal,
    lineCost: record.lineCost,
  };
}

async function soldLinesBetween(
  deps: ReportServiceDeps,
  from: string,
  to: string,
): Promise<SoldLine[]> {
  return (await deps.reports.soldLines(panamaDayRange(from, to))).map(toSoldLine);
}

const pct = (value: Decimal | null): string | null =>
  value === null ? null : serializePercentage(value);

function dishDto(dish: DishSales): ProfitabilityDishDto {
  return {
    dishId: dish.dishId,
    name: dish.name,
    portions: dish.portions,
    revenue: serializeMoney(dish.revenue),
    cost: serializeMoney(dish.cost),
    profit: serializeMoney(dish.profit),
    marginPct: pct(dish.marginPct),
  };
}

function buildProfitability(
  lines: readonly SoldLine[],
  from: string,
  to: string,
  limit: number,
): ProfitabilityDto {
  const summary = summarizeProfitability(lines);
  const ranking = rankDishes(summary.dishes, limit);
  return {
    from,
    to,
    limit,
    invoices: summary.invoices,
    portions: summary.portions,
    revenue: serializeMoney(summary.revenue),
    cost: serializeMoney(summary.cost),
    profit: serializeMoney(summary.profit),
    marginPct: pct(summary.marginPct),
    dishes: summary.dishes.map(dishDto),
    mostProfitable: ranking.mostProfitable.map(dishDto),
    leastProfitable: ranking.leastProfitable.map(dishDto),
  };
}

async function buildLosses(
  deps: ReportServiceDeps,
  from: string,
  to: string,
): Promise<LossReportDto> {
  const lines = await deps.orders.lostLines(panamaDayRange(from, to));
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
    from,
    to,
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

/**
 * Costo operativo con las ventas ya leídas. El personal y los gastos fijos se
 * piden a los mismos servicios que sus endpoints (`getPayroll`,
 * `listFixedExpenses`), así cada componente coincide con su endpoint (AC-S3-04).
 */
async function buildOperatingCost(
  deps: ReportServiceDeps,
  month: string,
  lines: readonly SoldLine[],
  losses: LossReportDto,
): Promise<OperatingCostDto> {
  const from = monthStart(month);
  const to = monthEnd(month);
  const [payroll, fixed, purchases] = await Promise.all([
    getPayroll({ employees: deps.employees, settings: deps.settings, clock: deps.clock }, month),
    listFixedExpenses(
      { fixedExpenses: deps.fixedExpenses, clock: deps.clock },
      { month, page: 1, pageSize: 1 },
    ),
    deps.reports.purchasesTotal(dayToDate(from), dayToDate(to)),
  ]);
  const composed = composeOperatingCost({
    ingredients: ingredientsConsumed(lines),
    payroll: payroll.total,
    fixedExpenses: fixed.monthTotal,
  });
  const burdenPct = new Decimal(payroll.contributions.css.pct)
    .plus(payroll.contributions.eduInsurance.pct)
    .plus(payroll.contributions.occupationalRisk.pct);
  return {
    month,
    ingredients: composed.ingredients,
    payroll: {
      base: payroll.subtotal,
      burden: {
        cssPct: payroll.contributions.css.pct,
        eduInsurancePct: payroll.contributions.eduInsurance.pct,
        occupationalRiskPct: payroll.contributions.occupationalRisk.pct,
        totalPct: serializeStoredPercentage(burdenPct),
        amount: payroll.contributions.total,
      },
      total: composed.payroll,
    },
    fixedExpenses: composed.fixedExpenses,
    total: composed.total,
    breakdownPct: composed.breakdownPct,
    info: {
      purchasesInMonth: serializeMoney(purchases),
      salesWithoutTax: serializeMoney(summarizeProfitability(lines).revenue),
      losses: losses.total,
    },
  };
}

/** GET /reports/operating-cost?month= (BR-31, BR-32). */
export async function operatingCost(
  deps: ReportServiceDeps,
  month: string = currentMonth(deps),
): Promise<OperatingCostDto> {
  const [lines, losses] = await Promise.all([
    soldLinesBetween(deps, monthStart(month), monthEnd(month)),
    buildLosses(deps, monthStart(month), monthEnd(month)),
  ]);
  return buildOperatingCost(deps, month, lines, losses);
}

/** GET /reports/profitability?from=&to=&limit= (BR-38, BR-39). */
export async function profitability(
  deps: ReportServiceDeps,
  query: { from: string; to: string; limit: number },
): Promise<ProfitabilityDto> {
  const lines = await soldLinesBetween(deps, query.from, query.to);
  return buildProfitability(lines, query.from, query.to, query.limit);
}

/** GET /reports/dashboard?month= — una sola lectura de ventas para todo el resumen. */
export async function dashboard(
  deps: ReportServiceDeps,
  month: string = currentMonth(deps),
): Promise<DashboardDto> {
  const from = monthStart(month);
  const to = monthEnd(month);
  const [lines, losses, activeAlerts] = await Promise.all([
    soldLinesBetween(deps, from, to),
    buildLosses(deps, from, to),
    deps.alerts.list({
      status: "ACTIVA",
      types: ["MARGEN_BAJO", "STOCK_BAJO"],
      skip: 0,
      take: DASHBOARD_ALERTS,
    }),
  ]);
  const operating = await buildOperatingCost(deps, month, lines, losses);
  const ranking = buildProfitability(lines, from, to, DASHBOARD_RANKING);
  const days = Array.from(
    { length: daysInMonth(month) },
    (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
  );
  const result = new Decimal(ranking.revenue).minus(operating.total);
  return {
    month,
    operatingCost: operating,
    sales: {
      invoices: ranking.invoices,
      portions: ranking.portions,
      revenue: ranking.revenue,
      cost: ranking.cost,
      profit: ranking.profit,
      marginPct: ranking.marginPct,
      operatingResult: serializeMoney(result),
    },
    losses: {
      portions: losses.portions,
      total: losses.total,
      byReason: losses.byReason,
      byDish: losses.byDish,
    },
    mostProfitable: ranking.mostProfitable,
    leastProfitable: ranking.leastProfitable,
    alerts: {
      active: activeAlerts.total,
      items: activeAlerts.items.map((alert) => ({
        id: alert.id,
        type: alert.type,
        targetName: alert.targetName,
        message: alert.message,
        dishId: alert.dishId,
        ingredientId: alert.ingredientId,
      })),
    },
    series: {
      salesByDay: salesByDay(lines, days).map((day) => ({
        day: day.day,
        revenue: serializeMoney(day.revenue),
        cost: serializeMoney(day.cost),
        profit: serializeMoney(day.profit),
      })),
    },
  };
}

export { buildLosses };
