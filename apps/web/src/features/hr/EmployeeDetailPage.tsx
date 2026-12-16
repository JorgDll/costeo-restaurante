import type { EmployeeDto, WorkLogDto } from "@costeo/shared";
import { Pencil, Power, Receipt, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router";
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  MonthSwitcher,
  Notice,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
  useToast,
} from "../../components";
import {
  Decimal,
  hasAtMostDecimals,
  isPositiveDecimal,
  normalizeDecimalInput,
} from "../../lib/decimal";
import { describeError, isStatus, splitFieldErrors } from "../../lib/errors";
import { formatDate, formatMoney, todayIso } from "../../lib/format";
import { currentMonth, formatMonth } from "../../lib/months";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { createWorkLog, deleteWorkLog, getEmployee, listWorkLogs, updateEmployee } from "./api";
import { EmployeeFormDialog } from "./EmployeeFormDialog";
import { formatHours, PAY_TYPE_LABEL } from "./labels";
import "./hr.css";

/** Detalle de un empleado: su pago, sus datos y, si cobra por hora, sus jornadas del mes. */
export function EmployeeDetailPage() {
  const { id = "" } = useParams();
  const employee = useResource((signal) => getEmployee(id, signal), [id]);

  if (employee.loading && !employee.data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton width="40%" height="32px" />
        <div className="fact-grid fact-grid--loading">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} height="72px" />
          ))}
        </div>
      </div>
    );
  }

  if (!employee.data) {
    return (
      <div className="page">
        <PageHeader title="Empleado" back={{ to: "/employees", label: "Empleados" }} />
        <ErrorState
          title="No pudimos abrir este empleado"
          message={describeError(employee.error)}
          onRetry={isStatus(employee.error, 404) ? undefined : employee.reload}
        />
      </div>
    );
  }

  return <EmployeeDetail employee={employee.data} onChange={employee.setData} />;
}

function EmployeeDetail({
  employee,
  onChange,
}: {
  employee: EmployeeDto;
  onChange: (value: EmployeeDto) => void;
}) {
  const { toast } = useToast();
  const canWrite = usePermission("hr", "write");
  const [editing, setEditing] = useState(false);
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  // BR-45: una salida que ya pasó no se deshace; hay que registrar un nuevo ingreso.
  const exitedBefore =
    !employee.active && employee.terminatedAt !== null && employee.terminatedAt < todayIso();

  const setActive = async (active: boolean) => {
    setToggling(true);
    setToggleError(null);
    try {
      const updated = await updateEmployee(employee.id, { active });
      onChange(updated);
      setConfirmingOff(false);
      toast(
        "success",
        active ? `${employee.fullName} reactivado` : `${employee.fullName} desactivado`,
        active
          ? "Vuelve a contar en la planilla desde hoy."
          : "Deja de contar en la planilla desde hoy. Su historial se conserva.",
      );
    } catch (error) {
      setToggleError(describeError(error));
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title={employee.fullName}
        back={{ to: "/employees", label: "Empleados" }}
        description={employee.position}
        meta={
          <>
            <Badge variant="info">{PAY_TYPE_LABEL[employee.payType]}</Badge>
            {!employee.active && <Badge variant="neutral">Desactivado</Badge>}
          </>
        }
        actions={
          canWrite && (
            <>
              <Button
                variant="secondary"
                icon={<Pencil size={16} />}
                onClick={() => setEditing(true)}
              >
                Editar
              </Button>
              {employee.active ? (
                <Button
                  variant="secondary"
                  icon={<Power size={16} />}
                  onClick={() => setConfirmingOff(true)}
                >
                  Desactivar
                </Button>
              ) : (
                !exitedBefore && (
                  <Button
                    variant="secondary"
                    icon={<Power size={16} />}
                    loading={toggling}
                    onClick={() => setActive(true)}
                  >
                    Reactivar
                  </Button>
                )
              )}
            </>
          )
        }
      />

      {exitedBefore && employee.terminatedAt && (
        <Notice tone="info" title="Su salida ya pasó">
          Salió el {formatDate(employee.terminatedAt)}. Para que vuelva a trabajar, registra un
          nuevo ingreso: así los meses anteriores conservan su costo.
        </Notice>
      )}

      {toggleError && !confirmingOff && (
        <Notice tone="bad" role="alert" title="No se pudo cambiar su estado">
          {toggleError}
        </Notice>
      )}

      <dl className="fact-grid">
        <div className="fact">
          <dt>{employee.payType === "FIJO" ? "Salario mensual" : "Tarifa por hora"}</dt>
          <dd className="tabular">
            {formatMoney(employee.monthlySalary ?? employee.hourlyRate ?? "0")}
          </dd>
        </div>
        <div className="fact">
          <dt>Ingreso</dt>
          <dd className="tabular">{formatDate(employee.hiredAt)}</dd>
        </div>
        <div className="fact">
          <dt>Salida</dt>
          <dd className="tabular">
            {employee.terminatedAt ? formatDate(employee.terminatedAt) : "Sigue en el equipo"}
          </dd>
        </div>
      </dl>

      {employee.payType === "POR_HORA" ? (
        <WorkLogsPanel employee={employee} canWrite={canWrite} />
      ) : (
        <Notice
          tone="info"
          title="Cobra un salario fijo"
          action={
            <Link to="/payroll" className="btn btn--secondary btn--sm">
              <Receipt size={14} aria-hidden="true" />
              Ver la planilla
            </Link>
          }
        >
          Su costo no depende de horas: en cada mes cuenta su salario por los días que estuvo en el
          equipo.
        </Notice>
      )}

      <EmployeeFormDialog
        open={editing}
        onClose={() => setEditing(false)}
        employee={employee}
        onSaved={(updated) => {
          setEditing(false);
          onChange(updated);
          toast("success", "Cambios guardados");
        }}
      />

      <Dialog
        open={confirmingOff}
        onClose={() => setConfirmingOff(false)}
        title={`¿Desactivar a ${employee.fullName}?`}
        description="Deja de contar en la planilla desde hoy y no se le pueden registrar horas. Sus jornadas y los meses pasados no cambian."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmingOff(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={toggling} onClick={() => setActive(false)}>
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
          <p>
            Hoy mismo aún puedes reactivarlo. Si pasa un día, para que vuelva habrá que registrar un
            nuevo ingreso.
          </p>
        )}
      </Dialog>
    </div>
  );
}

/** Jornadas del mes de un empleado por hora, con el formulario para registrar y corregir. */
function WorkLogsPanel({ employee, canWrite }: { employee: EmployeeDto; canWrite: boolean }) {
  const { toast } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const logs = useResource(
    (signal) => listWorkLogs(employee.id, month, signal),
    [employee.id, month],
    {
      keepPrevious: true,
    },
  );
  const [removing, setRemoving] = useState<WorkLogDto | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    if (!removing) return;
    setDeleting(true);
    setRemoveError(null);
    try {
      await deleteWorkLog(removing.id);
      toast("success", `Horas del ${formatDate(removing.workDate)} borradas`);
      setRemoving(null);
      logs.reload();
    } catch (error) {
      if (isStatus(error, 404)) {
        // Ya no existía (otra persona la borró): la lista está desactualizada.
        setRemoving(null);
        logs.reload();
      } else {
        setRemoveError(describeError(error));
      }
    } finally {
      setDeleting(false);
    }
  };

  const total = logs.data?.totalHours ?? "0";
  const cost = new Decimal(total).times(employee.hourlyRate ?? "0").toFixed(2);

  return (
    <section className="panel" aria-labelledby="work-logs-title">
      <div className="panel__bar">
        <h2 id="work-logs-title" className="panel__title">
          Horas trabajadas
        </h2>
        <MonthSwitcher
          month={month}
          onChange={setMonth}
          max={currentMonth()}
          label="Mes de las horas"
        />
      </div>

      {!employee.active && (
        <Notice tone="warn" title="Está desactivado">
          Aún puedes registrar o corregir horas de su período laboral. Las que ya tiene siguen aquí.
        </Notice>
      )}
      {canWrite && (
        <WorkLogForm
          employeeId={employee.id}
          hiredAt={employee.hiredAt}
          terminatedAt={employee.terminatedAt}
          onSaved={(log) => {
            toast("success", "Horas registradas", formatHours(log.hours));
            if (log.workDate.startsWith(month)) logs.reload();
            else setMonth(log.workDate.slice(0, 7));
          }}
        />
      )}

      {logs.error != null && !logs.data && (
        <ErrorState
          title="No pudimos cargar las horas"
          message={describeError(logs.error)}
          onRetry={logs.reload}
        />
      )}
      {logs.error != null && logs.data && (
        <RefreshError error={logs.error} what="las horas del mes" onRetry={logs.reload} />
      )}
      {logs.loading && !logs.data && <Skeleton height="120px" />}

      {logs.data && (
        <>
          <p className="work-total" aria-live="polite">
            {logs.data.data.length === 0 ? (
              <>Sin horas registradas en {formatMonth(month)}.</>
            ) : (
              <>
                <strong className="tabular">{formatHours(total)}</strong> en {formatMonth(month)} ·{" "}
                <strong className="tabular">{formatMoney(cost)}</strong> antes de cargas
              </>
            )}
          </p>
          {logs.data.data.length > 0 && (
            <Table
              caption={`Horas de ${employee.fullName} en ${formatMonth(month)}`}
              data={logs.data.data}
              rowKey={(log) => log.id}
              columns={[
                {
                  key: "day",
                  header: "Día",
                  render: (log) => <span className="tabular">{formatDate(log.workDate)}</span>,
                },
                {
                  key: "hours",
                  header: "Horas",
                  align: "right",
                  render: (log) => <span className="tabular">{formatHours(log.hours)}</span>,
                },
                {
                  key: "pay",
                  header: "Pago",
                  align: "right",
                  render: (log) => (
                    <span className="tabular">
                      {formatMoney(
                        new Decimal(log.hours).times(employee.hourlyRate ?? "0").toFixed(2),
                      )}
                    </span>
                  ),
                },
                ...(canWrite
                  ? [
                      {
                        key: "actions",
                        header: "Corregir",
                        align: "right" as const,
                        render: (log: WorkLogDto) => (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Trash2 size={16} />}
                            aria-label={`Borrar las horas del ${formatDate(log.workDate)}`}
                            onClick={() => {
                              setRemoveError(null);
                              setRemoving(log);
                            }}
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </>
      )}

      <Dialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="¿Borrar estas horas?"
        description={
          removing
            ? `${formatHours(removing.hours)} del ${formatDate(removing.workDate)}. Después puedes registrar ese día otra vez.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={deleting} onClick={remove}>
              Borrar horas
            </Button>
          </>
        }
      >
        {removeError ? (
          <Notice tone="bad" role="alert" title="No se pudo borrar">
            {removeError}
          </Notice>
        ) : (
          <p>Es para corregir un registro equivocado.</p>
        )}
      </Dialog>
    </section>
  );
}

type WorkLogErrors = Partial<Record<"workDate" | "hours" | "form", string>>;

function WorkLogForm({
  employeeId,
  hiredAt,
  terminatedAt,
  onSaved,
}: {
  employeeId: string;
  hiredAt: string;
  terminatedAt: string | null;
  onSaved: (log: WorkLogDto) => void;
}) {
  // BR-27: solo días del período laboral, de su ingreso a su salida (inclusive), sin futuro.
  const today = todayIso();
  const lastDay = terminatedAt !== null && terminatedAt < today ? terminatedAt : today;
  const [workDate, setWorkDate] = useState(lastDay);
  const [hours, setHours] = useState("");
  const [errors, setErrors] = useState<WorkLogErrors>({});
  const [saving, setSaving] = useState(false);

  const validate = (): WorkLogErrors => {
    const next: WorkLogErrors = {};
    if (!workDate) next.workDate = "Elige el día trabajado.";
    else if (workDate > today)
      next.workDate = "No se pueden registrar horas de días que no han llegado.";
    else if (workDate < hiredAt)
      next.workDate = `Es anterior a su ingreso (${formatDate(hiredAt)}).`;
    else if (terminatedAt !== null && workDate > terminatedAt)
      next.workDate = `Es posterior a su salida (${formatDate(terminatedAt)}).`;
    if (!isPositiveDecimal(hours)) next.hours = "Escribe las horas trabajadas (mayor que 0).";
    else if (!hasAtMostDecimals(hours, 3)) next.hours = "Usa como máximo 3 decimales.";
    else if (new Decimal(normalizeDecimalInput(hours)).gt(24)) {
      next.hours = "Una jornada no puede pasar de 24 horas.";
    }
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const log = await createWorkLog(employeeId, {
        workDate,
        hours: normalizeDecimalInput(hours),
      });
      setHours("");
      onSaved(log);
    } catch (error) {
      if (isStatus(error, 409)) {
        setErrors({ workDate: describeError(error) });
      } else {
        const { byField, rest } = splitFieldErrors<"workDate" | "hours" | "form">(error, {
          workDate: "workDate",
          hours: "hours",
        });
        setErrors({ ...byField, form: rest });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="work-form" onSubmit={submit} noValidate aria-label="Registrar horas">
      {errors.form && (
        <Notice tone="bad" role="alert" title="No se registraron las horas">
          {errors.form}
        </Notice>
      )}
      <div className="work-form__row">
        <Field
          label="Día"
          type="date"
          value={workDate}
          min={hiredAt}
          max={lastDay}
          hint={`Del ${formatDate(hiredAt)} al ${formatDate(lastDay)}`}
          onChange={(e) => setWorkDate(e.target.value)}
          error={errors.workDate}
          required
        />
        <Field
          label="Horas"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          error={errors.hours}
          hint="Hasta 24 por día"
          inputMode="decimal"
          autoComplete="off"
          placeholder="8"
          suffix="h"
          required
        />
        <Button type="submit" loading={saving} className="work-form__submit">
          Registrar horas
        </Button>
      </div>
    </form>
  );
}
