import type { PayrollDto } from "@costeo/shared";
import { Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  EmptyState,
  ErrorState,
  MonthSwitcher,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
} from "../../components";
import { Decimal } from "../../lib/decimal";
import { describeError } from "../../lib/errors";
import { formatMoney, formatWastePct } from "../../lib/format";
import { currentMonth, formatMonth } from "../../lib/months";
import { useResource } from "../../lib/useResource";
import { getPayroll } from "./api";
import { formatHours, PAY_TYPE_LABEL } from "./labels";
import "./hr.css";

/**
 * Planilla del mes (S3): lo que cuesta el equipo, empleado por empleado, y las
 * cargas patronales encima (BR-28, BR-29). La cuenta final se lee como una
 * libreta: planilla + cada carga = total con cargas.
 */
export function PayrollPage() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(currentMonth());
  const payroll = useResource((signal) => getPayroll(month, signal), [month], {
    keepPrevious: true,
  });
  const data = payroll.data;

  return (
    <div className="page">
      <PageHeader
        title="Planilla del mes"
        back={{ to: "/employees", label: "Empleados" }}
        description={
          data
            ? `${data.employees.length} ${data.employees.length === 1 ? "persona" : "personas"} en ${formatMonth(data.month)}, con sus cargas patronales.`
            : "Lo que cuesta tu equipo cada mes, con cargas."
        }
        actions={
          <MonthSwitcher
            month={month}
            onChange={setMonth}
            max={currentMonth()}
            label="Mes de la planilla"
          />
        }
      />

      {payroll.loading && !data && (
        <div aria-busy="true" className="page">
          <Skeleton height="220px" />
          <Skeleton height="160px" />
        </div>
      )}

      {payroll.error != null && !data && (
        <ErrorState
          title="No pudimos calcular la planilla"
          message={describeError(payroll.error)}
          onRetry={payroll.reload}
        />
      )}

      {payroll.error != null && data && (
        <RefreshError error={payroll.error} what="la planilla" onRetry={payroll.reload} />
      )}

      {data && data.month !== month && (
        <p className="sr-only" aria-live="polite">
          Cargando la planilla de {formatMonth(month)}.
        </p>
      )}

      {data && data.employees.length === 0 && (
        <EmptyState
          icon={<Users />}
          title={`Sin planilla en ${formatMonth(data.month)}`}
          description="Ningún empleado estuvo en el equipo ni registró horas ese mes. Cambia de mes o registra a tu equipo."
          actionLabel="Ir a empleados"
          onAction={() => navigate("/employees")}
        />
      )}

      {data && data.employees.length > 0 && (
        // Mientras llega otro mes se conserva el anterior, atenuado y marcado como ocupado.
        <div
          className={`payroll-body${data.month !== month ? " payroll-body--stale" : ""}`}
          aria-busy={data.month !== month || payroll.loading}
        >
          <PayrollBody data={data} />
        </div>
      )}
    </div>
  );
}

function PayrollBody({ data }: { data: PayrollDto }) {
  return (
    <>
      <section className="ledger" aria-label="Cuenta de la planilla">
        <dl className="ledger__rows">
          <div className="ledger__row">
            <dt>Planilla del mes</dt>
            <dd className="tabular">{formatMoney(data.subtotal)}</dd>
          </div>
          <Contribution
            label="CSS"
            pct={data.contributions.css.pct}
            amount={data.contributions.css.amount}
          />
          <Contribution
            label="Seguro educativo"
            pct={data.contributions.eduInsurance.pct}
            amount={data.contributions.eduInsurance.amount}
          />
          <Contribution
            label="Riesgo profesional"
            pct={data.contributions.occupationalRisk.pct}
            amount={data.contributions.occupationalRisk.amount}
          />
          <div className="ledger__row ledger__row--total">
            <dt>Cuesta con cargas</dt>
            <dd className="tabular">{formatMoney(data.total)}</dd>
          </div>
        </dl>
        <p className="ledger__note">
          Las cargas ({formatWastePct(sumPct(data))}) son las del patrón sobre la planilla. Se
          ajustan en Configuración. Cada importe se redondea a centavos por separado, así que las
          líneas de la tabla pueden sumar un centavo más o menos que la planilla.
        </p>
      </section>

      <Table
        caption={`Costo de personal en ${formatMonth(data.month)}`}
        data={data.employees}
        rowKey={(line) => line.employeeId}
        columns={[
          {
            key: "name",
            header: "Empleado",
            render: (line) => (
              <div className="cell-title">
                <Link to={`/employees/${line.employeeId}`} className="cell-title__link">
                  {line.fullName}
                </Link>
                <span className="cell-title__sub">{line.position}</span>
              </div>
            ),
          },
          {
            key: "basis",
            header: "Cómo se calcula",
            render: (line) =>
              line.payType === "FIJO" ? (
                <span className="cell-stack cell-stack--left">
                  <span className="tabular">
                    {formatMoney(line.monthlySalary ?? "0")} × {line.activeDays} de{" "}
                    {data.daysInMonth} días
                  </span>
                  <span className="cell-stack__sub">{PAY_TYPE_LABEL[line.payType]}</span>
                </span>
              ) : (
                <span className="cell-stack cell-stack--left">
                  <span className="tabular">
                    {formatHours(line.hours)} × {formatMoney(line.hourlyRate ?? "0")}
                  </span>
                  <span className="cell-stack__sub">{PAY_TYPE_LABEL[line.payType]}</span>
                </span>
              ),
          },
          {
            key: "cost",
            header: "Costo",
            align: "right",
            render: (line) => <span className="tabular">{formatMoney(line.cost)}</span>,
          },
        ]}
      />
    </>
  );
}

function Contribution({ label, pct, amount }: { label: string; pct: string; amount: string }) {
  return (
    <div className="ledger__row">
      <dt>
        {label} <span className="ledger__pct tabular">{formatWastePct(pct)}</span>
      </dt>
      <dd className="tabular">
        <span className="ledger__op" aria-hidden="true">
          +{" "}
        </span>
        {formatMoney(amount)}
      </dd>
    </div>
  );
}

/** Suma de los tres porcentajes para la nota, con decimal exacto (BR-02). */
function sumPct(data: PayrollDto): string {
  const { css, eduInsurance, occupationalRisk } = data.contributions;
  return new Decimal(css.pct).plus(eduInsurance.pct).plus(occupationalRisk.pct).toFixed(2);
}
