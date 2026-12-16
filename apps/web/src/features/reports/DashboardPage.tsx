import type { DashboardDto, ExportFormat } from "@costeo/shared";
import { Download } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import {
  Button,
  EmptyState,
  ErrorState,
  MetricCard,
  MonthSwitcher,
  Notice,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatMargin, formatMoney } from "../../lib/format";
import { currentMonth, formatMonth } from "../../lib/months";
import { useResource } from "../../lib/useResource";
import { targetLink } from "../alerts/labels";
import { LOSS_REASON_LABEL } from "../orders/labels";
import { downloadOperatingCost, downloadProfitability, getDashboard } from "./api";
import { CostDoughnut, SalesBars } from "./charts";
import "./reports.css";

const marginOrDash = (value: string | null) => (value === null ? "—" : formatMargin(value));

type Dish = DashboardDto["mostProfitable"][number];

/**
 * Dashboard del mes (S4, pantalla de inicio del ADMIN): lo que se vendió, lo
 * que cuesta operar y qué platos dejan más. Una sola lectura (`/reports/dashboard`)
 * alimenta todo, y cada gráfica trae su tabla de datos para quien no la ve.
 */
export function DashboardPage() {
  const [month, setMonth] = useState(currentMonth());
  const dashboard = useResource((signal) => getDashboard(month, signal), [month], {
    keepPrevious: true,
  });
  const data = dashboard.data;

  return (
    <div className="page">
      <PageHeader
        title="Dashboard"
        description={
          data
            ? summary(data, data.month === currentMonth())
            : "Ventas, costo operativo y platos más rentables del mes."
        }
        actions={
          <MonthSwitcher
            month={month}
            onChange={setMonth}
            max={currentMonth()}
            label="Mes del dashboard"
          />
        }
      />

      {dashboard.loading && !data && (
        <div aria-busy="true" className="page">
          <Skeleton height="110px" />
          <Skeleton height="300px" />
        </div>
      )}

      {dashboard.error != null && !data && (
        <ErrorState
          title="No pudimos cargar el dashboard"
          message={describeError(dashboard.error)}
          onRetry={dashboard.reload}
        />
      )}

      {dashboard.error != null && data && (
        <RefreshError error={dashboard.error} what="el dashboard" onRetry={dashboard.reload} />
      )}

      {data && data.month !== month && (
        <p className="sr-only" aria-live="polite">
          Cargando el dashboard de {formatMonth(month)}.
        </p>
      )}

      {data && (
        <div
          className={`dashboard-body${data.month !== month ? " dashboard-body--stale" : ""}`}
          aria-busy={data.month !== month || dashboard.loading}
        >
          <DashboardBody data={data} current={data.month === currentMonth()} />
        </div>
      )}
    </div>
  );
}

function summary(data: DashboardDto, current: boolean): string {
  if (data.sales.invoices === 0) return `Sin ventas facturadas en ${formatMonth(data.month)}.`;
  if (current) {
    return `${data.sales.invoices} facturas a la fecha en ${formatMonth(data.month)}. La planilla y los gastos fijos cuentan el mes completo.`;
  }
  const negative = data.sales.operatingResult.startsWith("-");
  const amount = formatMoney(data.sales.operatingResult.replace("-", ""));
  return `${data.sales.invoices} facturas en ${formatMonth(data.month)}: ${negative ? `las ventas no cubrieron el costo operativo por ${amount}` : `quedan ${amount} sobre el costo operativo`}.`;
}

function ExportButtons({
  what,
  run,
}: {
  what: string;
  run: (format: ExportFormat) => Promise<void>;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const start = async (format: ExportFormat) => {
    setBusy(format);
    try {
      await run(format);
    } catch (error) {
      toast("error", "No se pudo descargar", describeError(error));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="export-buttons">
      {(["xlsx", "pdf"] as const).map((format) => (
        <Button
          key={format}
          variant="secondary"
          size="sm"
          icon={<Download size={16} aria-hidden="true" />}
          loading={busy === format}
          disabled={busy !== null}
          onClick={() => start(format)}
          aria-label={`Descargar ${what} en ${format === "xlsx" ? "Excel" : "PDF"}`}
        >
          {format === "xlsx" ? "Excel" : "PDF"}
        </Button>
      ))}
    </div>
  );
}

function DishTable({ title, dishes, caption }: { title: string; dishes: Dish[]; caption: string }) {
  return (
    <section className="panel" aria-labelledby={`${caption}-title`}>
      <h2 className="panel__title" id={`${caption}-title`}>
        {title}
      </h2>
      {dishes.length === 0 ? (
        <p className="panel__empty">Todavía no hay platos vendidos este mes.</p>
      ) : (
        <Table
          caption={title}
          data={dishes}
          rowKey={(dish) => dish.dishId}
          columns={[
            { key: "name", header: "Plato", render: (dish) => dish.name },
            {
              key: "portions",
              header: "Porciones",
              align: "right",
              render: (dish) => <span className="tabular">{dish.portions}</span>,
            },
            {
              key: "profit",
              header: "Ganancia",
              align: "right",
              render: (dish) => <span className="tabular">{formatMoney(dish.profit)}</span>,
            },
            {
              key: "margin",
              header: "Margen",
              align: "right",
              render: (dish) => <span className="tabular">{marginOrDash(dish.marginPct)}</span>,
            },
          ]}
        />
      )}
    </section>
  );
}

function DashboardBody({ data, current }: { data: DashboardDto; current: boolean }) {
  const cost = data.operatingCost;
  const burden = cost.payroll.burden;
  const slices = [
    { label: "Ingredientes consumidos", amount: cost.ingredients },
    { label: "Personal con cargas", amount: cost.payroll.total },
    { label: "Gastos fijos", amount: cost.fixedExpenses },
  ];
  const hasSales = data.sales.invoices > 0;
  const result = data.sales.operatingResult;
  const negative = result.startsWith("-");

  return (
    <>
      <section className="metric-grid" aria-label="Cifras del mes">
        <MetricCard label="Ventas sin impuesto" value={formatMoney(data.sales.revenue)} />
        <MetricCard
          label="Ganancia de los platos"
          value={formatMoney(data.sales.profit)}
          change={`Margen ${marginOrDash(data.sales.marginPct)}`}
        />
        <MetricCard
          label="Costo operativo"
          value={formatMoney(cost.total)}
          change="Ingredientes + personal + gastos fijos"
        />
        <MetricCard
          label={current ? "Resultado a la fecha" : "Resultado del mes"}
          value={formatMoney(result)}
          change={
            current
              ? "Ventas a la fecha menos el costo del mes completo"
              : negative
                ? "Ventas por debajo del costo operativo"
                : "Ventas sobre el costo operativo"
          }
          changeType={current ? "neutral" : negative ? "negative" : "positive"}
        />
      </section>
      {current && (
        <p className="panel__note">
          Es el mes en curso: las ventas son las de hasta hoy, pero la planilla fija y los gastos
          fijos cuentan el mes completo, así que el resultado mejora a medida que avanza el mes.
        </p>
      )}

      {data.alerts.active > 0 && (
        <Notice
          tone="warn"
          title={`${data.alerts.active} ${data.alerts.active === 1 ? "alerta activa" : "alertas activas"}`}
          action={
            <Link to="/alerts" className="notice-link">
              Ver alertas
            </Link>
          }
        >
          <ul className="alert-list">
            {data.alerts.items.map((alert) => {
              const link = targetLink(alert);
              return (
                <li key={alert.id}>
                  {link ? <Link to={link.to}>{alert.targetName}</Link> : alert.targetName}
                  {": "}
                  {alert.message}
                </li>
              );
            })}
          </ul>
        </Notice>
      )}

      <div className="chart-columns">
        <section className="panel" aria-labelledby="cost-title">
          <div className="panel__head">
            <h2 className="panel__title" id="cost-title">
              Costo operativo de {formatMonth(data.month)}
            </h2>
            <ExportButtons
              what="el costo operativo"
              run={(format) => downloadOperatingCost(data.month, format)}
            />
          </div>
          <CostDoughnut
            slices={slices}
            label={`Costo operativo ${formatMoney(cost.total)}: ingredientes ${formatMoney(cost.ingredients)}, personal ${formatMoney(cost.payroll.total)}, gastos fijos ${formatMoney(cost.fixedExpenses)}.`}
          />
          <dl className="ledger__rows ledger--flat">
            <Row
              label="Ingredientes consumidos"
              amount={cost.ingredients}
              pct={cost.breakdownPct.ingredients}
            />
            <Row label="Personal: planilla" amount={cost.payroll.base} />
            <Row label={`Personal: cargas (${burden.totalPct} %)`} amount={burden.amount} plus />
            <Row
              label="Personal con cargas"
              amount={cost.payroll.total}
              pct={cost.breakdownPct.payroll}
              strong
            />
            <Row
              label="Gastos fijos"
              amount={cost.fixedExpenses}
              pct={cost.breakdownPct.fixedExpenses}
            />
            <div className="ledger__row ledger__row--total">
              <dt>Costo operativo</dt>
              <dd className="tabular">{formatMoney(cost.total)}</dd>
            </div>
          </dl>
          <p className="panel__note">
            Aparte, sin sumar al costo: compras del mes {formatMoney(cost.info.purchasesInMonth)} y
            pérdidas {formatMoney(cost.info.losses)}.
          </p>
        </section>

        <section className="panel" aria-labelledby="sales-title">
          <h2 className="panel__title" id="sales-title">
            Ventas por día
          </h2>
          {hasSales ? (
            <>
              <SalesBars
                days={data.series.salesByDay}
                label={`Ventas y ganancia de cada día de ${formatMonth(data.month)}.`}
              />
              <details className="chart-table">
                <summary>Ver los datos de la gráfica</summary>
                <Table
                  caption="Ventas y ganancia por día"
                  data={data.series.salesByDay.filter((day) => day.revenue !== "0.00")}
                  rowKey={(day) => day.day}
                  columns={[
                    { key: "day", header: "Día", render: (day) => day.day.slice(8) },
                    {
                      key: "revenue",
                      header: "Ventas",
                      align: "right",
                      render: (day) => <span className="tabular">{formatMoney(day.revenue)}</span>,
                    },
                    {
                      key: "profit",
                      header: "Ganancia",
                      align: "right",
                      render: (day) => <span className="tabular">{formatMoney(day.profit)}</span>,
                    },
                  ]}
                />
              </details>
            </>
          ) : (
            <EmptyState
              title="Sin ventas este mes"
              description="Cuando factures órdenes, aquí verás las ventas y la ganancia de cada día."
            />
          )}
        </section>
      </div>

      <div className="chart-columns">
        <div className="panel-stack">
          <div className="panel__head">
            <h2 className="panel__title">Rentabilidad por plato</h2>
            <ExportButtons
              what="la rentabilidad"
              run={(format) => downloadProfitability(data.month, format)}
            />
          </div>
          <DishTable title="Más rentables" dishes={data.mostProfitable} caption="most" />
          <DishTable title="Menos rentables" dishes={data.leastProfitable} caption="least" />
        </div>

        <section className="panel" aria-labelledby="losses-title">
          <h2 className="panel__title" id="losses-title">
            Pérdidas del mes
          </h2>
          {data.losses.portions === 0 ? (
            <p className="panel__empty">Sin pérdidas este mes.</p>
          ) : (
            <>
              <p className="panel__note">
                {data.losses.portions} {data.losses.portions === 1 ? "porción" : "porciones"} por{" "}
                <strong className="tabular">{formatMoney(data.losses.total)}</strong>, aparte del
                costo operativo.
              </p>
              <Table
                caption="Pérdidas por motivo"
                data={data.losses.byReason}
                rowKey={(row) => row.reason}
                columns={[
                  {
                    key: "reason",
                    header: "Motivo",
                    render: (row) => LOSS_REASON_LABEL[row.reason],
                  },
                  {
                    key: "portions",
                    header: "Porciones",
                    align: "right",
                    render: (row) => <span className="tabular">{row.portions}</span>,
                  },
                  {
                    key: "cost",
                    header: "Costo",
                    align: "right",
                    render: (row) => <span className="tabular">{formatMoney(row.cost)}</span>,
                  },
                ]}
              />
              <Table
                caption="Pérdidas por plato"
                data={data.losses.byDish}
                rowKey={(row) => row.dishId}
                columns={[
                  { key: "name", header: "Plato", render: (row) => row.name },
                  {
                    key: "portions",
                    header: "Porciones",
                    align: "right",
                    render: (row) => <span className="tabular">{row.portions}</span>,
                  },
                  {
                    key: "cost",
                    header: "Costo",
                    align: "right",
                    render: (row) => <span className="tabular">{formatMoney(row.cost)}</span>,
                  },
                ]}
              />
            </>
          )}
        </section>
      </div>
    </>
  );
}

function Row({
  label,
  amount,
  pct,
  plus = false,
  strong = false,
}: {
  label: string;
  amount: string;
  pct?: string;
  plus?: boolean;
  strong?: boolean;
}) {
  return (
    <div className={`ledger__row${strong ? " ledger__row--strong" : ""}`}>
      <dt>
        {label}
        {pct !== undefined && <span className="ledger__pct tabular"> {pct} %</span>}
      </dt>
      <dd className="tabular">
        {plus && (
          <span className="ledger__op" aria-hidden="true">
            +{" "}
          </span>
        )}
        {formatMoney(amount)}
      </dd>
    </div>
  );
}
