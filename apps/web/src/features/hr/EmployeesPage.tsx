import type { EmployeeDto } from "@costeo/shared";
import { Plus, Receipt, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  RefreshError,
  Table,
  TableSkeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatDate, formatMoney } from "../../lib/format";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { listAllEmployees } from "./api";
import { EmployeeFormDialog } from "./EmployeeFormDialog";
import { PAY_TYPE_LABEL } from "./labels";
import "./hr.css";

type Filter = "all" | "FIJO" | "POR_HORA" | "inactive";

const FILTER_LABELS: Record<Filter, string> = {
  all: "Todos",
  FIJO: "Salario fijo",
  POR_HORA: "Por hora",
  inactive: "Desactivados",
};

function matchesFilter(employee: EmployeeDto, filter: Filter): boolean {
  switch (filter) {
    case "FIJO":
    case "POR_HORA":
      return employee.active && employee.payType === filter;
    case "inactive":
      return !employee.active;
    default:
      return true;
  }
}

/** Sin tildes ni mayúsculas, para que "alvaro" encuentre "Álvaro". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Lista de empleados (S3): quién trabaja, cómo se le paga y desde cuándo. La
 * conclusión va arriba (cuántos, de qué tipo); desactivar no borra nada
 * porque un empleado con horas guarda su historial (BR-45).
 */
export function EmployeesPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const canWrite = usePermission("hr", "write");
  const employees = useResource((signal) => listAllEmployees(signal), []);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);

  const all = employees.data ?? [];
  const counts = useMemo(
    () => ({
      all: all.length,
      FIJO: all.filter((e) => matchesFilter(e, "FIJO")).length,
      POR_HORA: all.filter((e) => matchesFilter(e, "POR_HORA")).length,
      inactive: all.filter((e) => matchesFilter(e, "inactive")).length,
    }),
    [all],
  );

  const visible = useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      (e) =>
        matchesFilter(e, filter) &&
        (q === "" || fold(e.fullName).includes(q) || fold(e.position).includes(q)),
    );
  }, [all, query, filter]);

  return (
    <div className="page">
      <PageHeader
        title="Empleados"
        description={
          employees.data
            ? summarize(counts)
            : "Tu equipo, cómo se le paga y cuánto cuesta cada mes."
        }
        actions={
          <>
            <Link to="/payroll" className="btn btn--secondary btn--md">
              <Receipt size={16} aria-hidden="true" />
              Planilla del mes
            </Link>
            {canWrite && (
              <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
                Nuevo empleado
              </Button>
            )}
          </>
        }
      />

      {employees.loading && !employees.data && <TableSkeleton rows={6} cols={4} />}

      {employees.error != null && !employees.data && (
        <ErrorState
          title="No pudimos cargar los empleados"
          message={describeError(employees.error)}
          onRetry={employees.reload}
        />
      )}

      {employees.error != null && employees.data && (
        <RefreshError
          error={employees.error}
          what="la lista de empleados"
          onRetry={employees.reload}
        />
      )}

      {employees.data && all.length === 0 && (
        <EmptyState
          icon={<Users />}
          title="Registra a tu primer empleado"
          description="Con su pago y su fecha de ingreso, la planilla del mes ya sabe cuánto cuesta tu equipo."
          actionLabel={canWrite ? "Nuevo empleado" : undefined}
          onAction={canWrite ? () => setCreating(true) : undefined}
        />
      )}

      {employees.data && all.length > 0 && (
        <>
          <div className="list-toolbar">
            <Field
              type="search"
              label="Buscar"
              placeholder="Nombre o cargo"
              icon={<Search size={16} />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="list-toolbar__search"
              autoComplete="off"
            />
            <fieldset className="filter-chips">
              <legend className="sr-only">Mostrar</legend>
              {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className="filter-chip"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  disabled={key !== "all" && counts[key] === 0}
                >
                  {FILTER_LABELS[key]}
                  <span className="filter-chip__count tabular">{counts[key]}</span>
                </button>
              ))}
            </fieldset>
          </div>

          <p className="sr-only" aria-live="polite">
            {visible.length} de {all.length} empleados
          </p>

          {visible.length === 0 ? (
            <div className="list-empty">
              <p>
                Ningún empleado coincide
                {query.trim() ? ` con «${query.trim()}»` : " con este filtro"}.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Ver todos
              </Button>
            </div>
          ) : (
            <Table
              caption="Empleados con su tipo de pago y su fecha de ingreso"
              data={visible}
              rowKey={(e) => e.id}
              rowClassName={(e) => (e.active ? undefined : "row--inactive")}
              columns={[
                {
                  key: "name",
                  header: "Empleado",
                  render: (e) => (
                    <div className="cell-title">
                      <Link to={`/employees/${e.id}`} className="cell-title__link">
                        {e.fullName}
                      </Link>
                      <span className="cell-title__sub">
                        {e.position}
                        {!e.active && <Badge variant="neutral">Desactivado</Badge>}
                      </span>
                    </div>
                  ),
                },
                {
                  key: "pay",
                  header: "Pago",
                  align: "right",
                  render: (e) => (
                    <span className="cell-stack">
                      <span className="tabular">
                        {e.monthlySalary !== null
                          ? formatMoney(e.monthlySalary)
                          : formatMoney(e.hourlyRate ?? "0")}
                        <span className="unit-suffix">
                          {e.payType === "FIJO" ? " / mes" : " / hora"}
                        </span>
                      </span>
                      <span className="cell-stack__sub">{PAY_TYPE_LABEL[e.payType]}</span>
                    </span>
                  ),
                },
                {
                  key: "since",
                  header: "Ingreso",
                  align: "right",
                  render: (e) => (
                    <span className="cell-stack">
                      <span className="tabular">{formatDate(e.hiredAt)}</span>
                      {e.terminatedAt && (
                        <span className="cell-stack__sub tabular">
                          salió el {formatDate(e.terminatedAt)}
                        </span>
                      )}
                    </span>
                  ),
                },
              ]}
            />
          )}
        </>
      )}

      <EmployeeFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(created) => {
          setCreating(false);
          toast(
            "success",
            `${created.fullName} agregado`,
            created.payType === "POR_HORA"
              ? "Registra sus horas para que cuente en la planilla."
              : "Ya cuenta en la planilla del mes.",
          );
          navigate(`/employees/${created.id}`);
        }}
      />
    </div>
  );
}

function summarize(counts: { all: number; FIJO: number; POR_HORA: number; inactive: number }) {
  if (counts.all === 0) return "Todavía no hay empleados.";
  const parts = [`${counts.all} ${counts.all === 1 ? "empleado" : "empleados"}`];
  if (counts.FIJO > 0) parts.push(`${counts.FIJO} con salario fijo`);
  if (counts.POR_HORA > 0) parts.push(`${counts.POR_HORA} por hora`);
  if (counts.inactive > 0) {
    parts.push(`${counts.inactive} ${counts.inactive === 1 ? "desactivado" : "desactivados"}`);
  }
  return parts.join(" · ");
}
