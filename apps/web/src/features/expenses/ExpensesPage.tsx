import type { FixedExpenseDto } from "@costeo/shared";
import { DollarSign, Pencil, Plus, Power } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  MonthSwitcher,
  Notice,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
  TableSkeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatDate, formatMoney, todayIso } from "../../lib/format";
import { currentMonth, formatMonth } from "../../lib/months";
import { useResource } from "../../lib/useResource";
import "../hr/hr.css";
import { listFixedExpenses, updateFixedExpense } from "./api";
import { ExpenseFormDialog } from "./ExpenseFormDialog";
import { CATEGORY_LABEL, PERIODICITY_LABEL } from "./labels";
import "./expenses.css";

/**
 * Gastos fijos (S3): alquiler, servicios y otros costos que se pagan aunque no
 * se venda nada. La conclusión es el total del mes; un gasto anual aporta un
 * doceavo y uno fuera de su vigencia no cuenta (BR-30). Desactivar no borra:
 * fija el fin en hoy para que los meses pasados conserven su costo.
 */
export function ExpensesPage() {
  const { toast } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const expenses = useResource((signal) => listFixedExpenses(month, signal), [month], {
    keepPrevious: true,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FixedExpenseDto | null>(null);
  const [deactivating, setDeactivating] = useState<FixedExpenseDto | null>(null);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const data = expenses.data;

  const setActive = async (expense: FixedExpenseDto, active: boolean) => {
    setToggling(true);
    setToggleError(null);
    try {
      await updateFixedExpense(expense.id, { active });
      setDeactivating(null);
      toast(
        "success",
        active ? `${expense.description} reactivado` : `${expense.description} desactivado`,
        active
          ? "Vuelve a contar en el mes."
          : "Deja de contar desde hoy; los meses pasados no cambian.",
      );
      expenses.reload();
    } catch (error) {
      setToggleError(describeError(error));
    } finally {
      setToggling(false);
    }
  };

  const saved = (message: string) => {
    setCreating(false);
    setEditing(null);
    toast("success", message);
    expenses.reload();
  };

  return (
    <div className="page">
      <PageHeader
        title="Gastos fijos"
        description={
          data ? summarize(data.data, data.month) : "Lo que pagas cada mes aunque no vendas nada."
        }
        actions={
          <>
            <MonthSwitcher month={month} onChange={setMonth} label="Mes de los gastos" />
            <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
              Nuevo gasto
            </Button>
          </>
        }
      />

      {expenses.loading && !data && (
        <div aria-busy="true" className="page">
          <Skeleton height="96px" />
          <TableSkeleton rows={5} cols={4} />
        </div>
      )}

      {expenses.error != null && !data && (
        <ErrorState
          title="No pudimos cargar los gastos fijos"
          message={describeError(expenses.error)}
          onRetry={expenses.reload}
        />
      )}

      {expenses.error != null && data && (
        <RefreshError error={expenses.error} what="los gastos fijos" onRetry={expenses.reload} />
      )}

      {data && data.data.length === 0 && (
        <EmptyState
          icon={<DollarSign />}
          title="Registra tu primer gasto fijo"
          description="Alquiler, luz, agua, internet… Con ellos el costo operativo del mes deja de ser una sorpresa."
          actionLabel="Nuevo gasto"
          onAction={() => setCreating(true)}
        />
      )}

      {data && data.data.length > 0 && (
        <>
          <section className="ledger" aria-label="Total del mes">
            <dl className="ledger__rows">
              <div className="ledger__row ledger__row--total">
                <dt>Gastos fijos de {formatMonth(data.month)}</dt>
                <dd className="tabular">{formatMoney(data.monthTotal)}</dd>
              </div>
            </dl>
            <p className="ledger__note">
              Un gasto anual cuenta un doceavo cada mes. Los que todavía no empiezan o ya terminaron
              no suman.
            </p>
          </section>

          <Table
            caption={`Gastos fijos y lo que aportan a ${formatMonth(data.month)}`}
            data={data.data}
            rowKey={(e) => e.id}
            rowClassName={(e) => (e.inForce ? undefined : "row--inactive")}
            columns={[
              {
                key: "name",
                header: "Gasto",
                render: (e) => (
                  <div className="cell-title">
                    <span className="cell-title__link">{e.description}</span>
                    <span className="cell-title__sub">
                      {CATEGORY_LABEL[e.category]}
                      {!e.active && <Badge variant="neutral">Desactivado</Badge>}
                    </span>
                  </div>
                ),
              },
              {
                key: "amount",
                header: "Monto",
                align: "right",
                render: (e) => (
                  <span className="cell-stack">
                    <span className="tabular">{formatMoney(e.amount)}</span>
                    <span className="cell-stack__sub">{PERIODICITY_LABEL[e.periodicity]}</span>
                  </span>
                ),
              },
              {
                key: "range",
                header: "Vigencia",
                render: (e) => (
                  <span className="tabular">
                    {formatDate(e.startsOn)} – {e.endsOn ? formatDate(e.endsOn) : "sin fin"}
                  </span>
                ),
              },
              {
                key: "month",
                header: `En ${formatMonth(data.month)}`,
                align: "right",
                render: (e) =>
                  e.inForce ? (
                    <span className="tabular">{formatMoney(e.monthAmount)}</span>
                  ) : (
                    <Badge variant="neutral">Fuera de vigencia</Badge>
                  ),
              },
              {
                key: "actions",
                header: "Acciones",
                align: "right",
                render: (e) => (
                  <span className="row-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Pencil size={16} />}
                      aria-label={`Editar ${e.description}`}
                      onClick={() => setEditing(e)}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Power size={16} />}
                      disabled={!e.active && e.endsOn !== null && e.endsOn < todayIso()}
                      title={
                        !e.active && e.endsOn !== null && e.endsOn < todayIso()
                          ? `Terminó el ${formatDate(e.endsOn)}: registra un nuevo gasto en lugar de reactivarlo.`
                          : undefined
                      }
                      aria-label={`${e.active ? "Desactivar" : "Reactivar"} ${e.description}`}
                      onClick={() => {
                        setToggleError(null);
                        if (e.active) setDeactivating(e);
                        else void setActive(e, true);
                      }}
                    />
                  </span>
                ),
              },
            ]}
          />
          {toggleError && !deactivating && (
            <Notice tone="bad" role="alert" title="No se pudo reactivar">
              {toggleError}
            </Notice>
          )}
        </>
      )}

      <ExpenseFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(created) => saved(`${created.description} agregado`)}
      />
      <ExpenseFormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        expense={editing ?? undefined}
        onSaved={() => saved("Cambios guardados")}
      />

      <Dialog
        open={deactivating !== null}
        onClose={() => setDeactivating(null)}
        title={`¿Desactivar ${deactivating?.description ?? "este gasto"}?`}
        description="Deja de contar desde hoy. Los meses pasados conservan su costo. Hoy mismo aún puedes reactivarlo; después habrá que registrar un nuevo gasto."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeactivating(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={toggling}
              onClick={() => deactivating && setActive(deactivating, false)}
            >
              Desactivar
            </Button>
          </>
        }
      >
        {toggleError ? (
          <Notice tone="bad" role="alert" title="No se pudo desactivar">
            {toggleError}
          </Notice>
        ) : (
          <p>Si solo cambió el monto, mejor edítalo.</p>
        )}
      </Dialog>
    </div>
  );
}

function summarize(expenses: FixedExpenseDto[], month: string): string {
  const inForce = expenses.filter((e) => e.inForce).length;
  if (inForce === 0) return `Ningún gasto cuenta en ${formatMonth(month)}.`;
  return `${inForce} ${inForce === 1 ? "gasto cuenta" : "gastos cuentan"} en ${formatMonth(month)}.`;
}
