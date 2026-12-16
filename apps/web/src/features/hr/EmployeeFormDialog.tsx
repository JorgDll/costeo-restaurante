import type {
  EmployeeCreateInput,
  EmployeeDto,
  EmployeeUpdateInput,
  PayType,
} from "@costeo/shared";
import { PAY_TYPES } from "@costeo/shared";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Dialog, Field, Notice, Select } from "../../components";
import { hasAtMostDecimals, isPositiveDecimal, normalizeDecimalInput } from "../../lib/decimal";
import { splitFieldErrors } from "../../lib/errors";
import { createEmployee, updateEmployee } from "./api";
import { PAY_TYPE_LABEL } from "./labels";

interface EmployeeFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Si viene, el formulario edita a ese empleado; si no, crea uno nuevo. */
  employee?: EmployeeDto;
  onSaved: (employee: EmployeeDto) => void;
}

type FieldName =
  "fullName" | "position" | "monthlySalary" | "hourlyRate" | "hiredAt" | "terminatedAt" | "form";
type Errors = Partial<Record<FieldName, string>>;

/**
 * Crear o editar un empleado. El tipo de pago se elige al crearlo y no se
 * cambia después: dejaría mal la planilla de los meses ya pasados (BR-26).
 */
export function EmployeeFormDialog({ open, onClose, employee, onSaved }: EmployeeFormDialogProps) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      title={employee ? `Editar a ${employee.fullName}` : "Nuevo empleado"}
      description={
        employee
          ? "Los cambios cuentan desde el mes en curso en la planilla."
          : "Con su pago y su fecha de ingreso ya entra en la planilla del mes."
      }
    >
      {open && (
        <EmployeeForm
          key={employee?.id ?? "new"}
          employee={employee}
          onCancel={onClose}
          onSaved={onSaved}
          onDirty={() => setDirty(true)}
        />
      )}
    </Dialog>
  );
}

function EmployeeForm({
  employee,
  onCancel,
  onSaved,
  onDirty,
}: {
  employee?: EmployeeDto;
  onCancel: () => void;
  onSaved: (employee: EmployeeDto) => void;
  /** El usuario cambió algo: cerrar con Esc pedirá confirmación. */
  onDirty: () => void;
}) {
  const [fullName, setFullName] = useState(employee?.fullName ?? "");
  const [position, setPosition] = useState(employee?.position ?? "");
  const [payType, setPayType] = useState<PayType>(employee?.payType ?? "FIJO");
  const [monthlySalary, setMonthlySalary] = useState(employee?.monthlySalary ?? "");
  const [hourlyRate, setHourlyRate] = useState(employee?.hourlyRate ?? "");
  const [hiredAt, setHiredAt] = useState(employee?.hiredAt ?? "");
  const [terminatedAt, setTerminatedAt] = useState(employee?.terminatedAt ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const isFixed = payType === "FIJO";
  // BR-26: el monto vive en el empleado, no por mes; cambiarlo recalcula meses pasados.
  const amountChanged =
    employee !== undefined &&
    (isFixed
      ? normalizeDecimalInput(monthlySalary) !== employee.monthlySalary
      : normalizeDecimalInput(hourlyRate) !== employee.hourlyRate);

  const validate = (): Errors => {
    const next: Errors = {};
    if (!fullName.trim()) next.fullName = "Escribe el nombre completo.";
    if (!position.trim()) next.position = "Escribe el cargo, por ejemplo Mesero o Cocinera.";
    const amount = isFixed ? monthlySalary : hourlyRate;
    const key = isFixed ? "monthlySalary" : "hourlyRate";
    if (!isPositiveDecimal(amount)) {
      next[key] = isFixed
        ? "Escribe el salario mensual (mayor que 0)."
        : "Escribe la tarifa por hora (mayor que 0).";
    } else if (!hasAtMostDecimals(amount, 2)) {
      next[key] = "Usa como máximo 2 decimales (centavos).";
    }
    if (!hiredAt) next.hiredAt = "Elige la fecha de ingreso.";
    if (terminatedAt && hiredAt && terminatedAt < hiredAt) {
      next.terminatedAt = "La salida no puede ser anterior al ingreso.";
    }
    return next;
  };

  const buildCreate = (): EmployeeCreateInput => ({
    fullName: fullName.trim(),
    position: position.trim(),
    payType,
    ...(isFixed
      ? { monthlySalary: normalizeDecimalInput(monthlySalary) }
      : { hourlyRate: normalizeDecimalInput(hourlyRate) }),
    hiredAt,
    ...(terminatedAt ? { terminatedAt } : {}),
  });

  const buildUpdate = (current: EmployeeDto): EmployeeUpdateInput => {
    const input: EmployeeUpdateInput = {};
    if (fullName.trim() !== current.fullName) input.fullName = fullName.trim();
    if (position.trim() !== current.position) input.position = position.trim();
    if (isFixed && normalizeDecimalInput(monthlySalary) !== current.monthlySalary) {
      input.monthlySalary = normalizeDecimalInput(monthlySalary);
    }
    if (!isFixed && normalizeDecimalInput(hourlyRate) !== current.hourlyRate) {
      input.hourlyRate = normalizeDecimalInput(hourlyRate);
    }
    if (hiredAt !== current.hiredAt) input.hiredAt = hiredAt;
    if (terminatedAt !== (current.terminatedAt ?? "")) input.terminatedAt = terminatedAt || null;
    return input;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (employee) {
        const input = buildUpdate(employee);
        onSaved(
          Object.keys(input).length === 0 ? employee : await updateEmployee(employee.id, input),
        );
      } else {
        onSaved(await createEmployee(buildCreate()));
      }
    } catch (error) {
      const { byField, rest } = splitFieldErrors<FieldName>(error, {
        fullName: "fullName",
        position: "position",
        monthlySalary: "monthlySalary",
        hourlyRate: "hourlyRate",
        hiredAt: "hiredAt",
        terminatedAt: "terminatedAt",
      });
      setErrors({ ...byField, form: rest });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} onChange={onDirty} noValidate>
      {errors.form && (
        <Notice tone="bad" title="No se pudo guardar" role="alert">
          {errors.form}
        </Notice>
      )}
      <Field
        label="Nombre completo"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        error={errors.fullName}
        autoComplete="off"
        maxLength={120}
        required
        data-autofocus
      />
      <Field
        label="Cargo"
        value={position}
        onChange={(e) => setPosition(e.target.value)}
        error={errors.position}
        autoComplete="off"
        maxLength={120}
        required
      />
      <div className="form-grid">
        <Select
          label="Tipo de pago"
          value={payType}
          onChange={(e) => setPayType(e.target.value as PayType)}
          options={PAY_TYPES.map((type) => ({ value: type, label: PAY_TYPE_LABEL[type] }))}
          disabled={Boolean(employee)}
          hint={
            employee
              ? "No se cambia: reescribiría la planilla de meses pasados."
              : "Fijo cobra un salario al mes; por hora cobra las horas que registres."
          }
        />
        {isFixed ? (
          <Field
            label="Salario mensual"
            value={monthlySalary}
            onChange={(e) => setMonthlySalary(e.target.value)}
            error={errors.monthlySalary}
            inputMode="decimal"
            autoComplete="off"
            placeholder="900.00"
            icon={<span className="field__currency">$</span>}
            hint="Si entra o sale a mitad de mes, se paga por los días que estuvo."
            required
          />
        ) : (
          <Field
            label="Tarifa por hora"
            value={hourlyRate}
            onChange={(e) => setHourlyRate(e.target.value)}
            error={errors.hourlyRate}
            inputMode="decimal"
            autoComplete="off"
            placeholder="3.25"
            icon={<span className="field__currency">$</span>}
            required
          />
        )}
      </div>
      {amountChanged && (
        <Notice tone="warn" title="El nuevo monto se aplica también a los meses pasados">
          Cada empleado guarda un solo {isFixed ? "salario" : "valor por hora"}: la planilla de
          meses anteriores se calcula con el monto nuevo.
        </Notice>
      )}
      <div className="form-grid">
        <Field
          label="Fecha de ingreso"
          type="date"
          value={hiredAt}
          onChange={(e) => setHiredAt(e.target.value)}
          error={errors.hiredAt}
          required
        />
        {employee && (
          <Field
            label="Fecha de salida (opcional)"
            type="date"
            value={terminatedAt}
            min={hiredAt || undefined}
            onChange={(e) => setTerminatedAt(e.target.value)}
            error={errors.terminatedAt}
            hint="Cuenta como último día en la planilla."
          />
        )}
      </div>
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          {employee ? "Guardar cambios" : "Crear empleado"}
        </Button>
      </div>
    </form>
  );
}
