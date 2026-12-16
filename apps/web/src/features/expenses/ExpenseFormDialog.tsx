import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type FixedExpenseCreateInput,
  type FixedExpenseDto,
  type FixedExpenseUpdateInput,
  PERIODICITIES,
  type Periodicity,
} from "@costeo/shared";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Dialog, Field, Notice, Select } from "../../components";
import {
  Decimal,
  hasAtMostDecimals,
  isPositiveDecimal,
  normalizeDecimalInput,
} from "../../lib/decimal";
import { splitFieldErrors } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { createFixedExpense, updateFixedExpense } from "./api";
import { CATEGORY_LABEL, PERIODICITY_LABEL } from "./labels";

interface ExpenseFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Si viene, el formulario edita ese gasto; si no, crea uno nuevo. */
  expense?: FixedExpenseDto;
  onSaved: (expense: FixedExpenseDto) => void;
}

type FieldName = "description" | "amount" | "startsOn" | "endsOn" | "form";
type Errors = Partial<Record<FieldName, string>>;

/** Crear o editar un gasto fijo: categoría, monto, periodicidad y vigencia (BR-30). */
export function ExpenseFormDialog({ open, onClose, expense, onSaved }: ExpenseFormDialogProps) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      title={expense ? `Editar ${expense.description}` : "Nuevo gasto fijo"}
      description="Cuenta en cada mes de su vigencia; uno anual se reparte entre los 12 meses."
    >
      {open && (
        <ExpenseForm
          key={expense?.id ?? "new"}
          expense={expense}
          onCancel={onClose}
          onSaved={onSaved}
          onDirty={() => setDirty(true)}
        />
      )}
    </Dialog>
  );
}

function ExpenseForm({
  expense,
  onCancel,
  onSaved,
  onDirty,
}: {
  expense?: FixedExpenseDto;
  onCancel: () => void;
  onSaved: (expense: FixedExpenseDto) => void;
  /** El usuario cambió algo: cerrar con Esc pedirá confirmación. */
  onDirty: () => void;
}) {
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "ALQUILER");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [amount, setAmount] = useState(expense?.amount ?? "");
  const [periodicity, setPeriodicity] = useState<Periodicity>(expense?.periodicity ?? "MENSUAL");
  const [startsOn, setStartsOn] = useState(expense?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(expense?.endsOn ?? "");
  // BR-30: el monto y la periodicidad viven en el gasto; cambiarlos recalcula meses pasados.
  const amountChanged =
    expense !== undefined &&
    (normalizeDecimalInput(amount) !== expense.amount || periodicity !== expense.periodicity);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const perMonth =
    periodicity === "ANUAL" && isPositiveDecimal(amount) && hasAtMostDecimals(amount, 2)
      ? new Decimal(normalizeDecimalInput(amount)).dividedBy(12).toFixed(2)
      : null;

  const validate = (): Errors => {
    const next: Errors = {};
    if (!description.trim())
      next.description = "Escribe en qué es el gasto, por ejemplo Alquiler del local.";
    if (!isPositiveDecimal(amount)) next.amount = "Escribe el monto (mayor que 0).";
    else if (!hasAtMostDecimals(amount, 2)) next.amount = "Usa como máximo 2 decimales (centavos).";
    if (!startsOn) next.startsOn = "Elige desde cuándo cuenta.";
    if (endsOn && startsOn && endsOn < startsOn)
      next.endsOn = "El fin no puede ser anterior al inicio.";
    return next;
  };

  const buildCreate = (): FixedExpenseCreateInput => ({
    category,
    description: description.trim(),
    amount: normalizeDecimalInput(amount),
    periodicity,
    startsOn,
    ...(endsOn ? { endsOn } : {}),
  });

  const buildUpdate = (current: FixedExpenseDto): FixedExpenseUpdateInput => {
    const input: FixedExpenseUpdateInput = {};
    if (category !== current.category) input.category = category;
    if (description.trim() !== current.description) input.description = description.trim();
    if (normalizeDecimalInput(amount) !== current.amount)
      input.amount = normalizeDecimalInput(amount);
    if (periodicity !== current.periodicity) input.periodicity = periodicity;
    if (startsOn !== current.startsOn) input.startsOn = startsOn;
    if (endsOn !== (current.endsOn ?? "")) input.endsOn = endsOn || null;
    return input;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (expense) {
        const input = buildUpdate(expense);
        onSaved(
          Object.keys(input).length === 0 ? expense : await updateFixedExpense(expense.id, input),
        );
      } else {
        onSaved(await createFixedExpense(buildCreate()));
      }
    } catch (error) {
      const { byField, rest } = splitFieldErrors<FieldName>(error, {
        description: "description",
        amount: "amount",
        startsOn: "startsOn",
        endsOn: "endsOn",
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
      <div className="form-grid">
        <Select
          label="Categoría"
          value={category}
          onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
          options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
        />
        <Select
          label="Se paga"
          value={periodicity}
          onChange={(e) => setPeriodicity(e.target.value as Periodicity)}
          options={PERIODICITIES.map((p) => ({ value: p, label: PERIODICITY_LABEL[p] }))}
        />
      </div>
      <Field
        label="Descripción"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={errors.description}
        autoComplete="off"
        maxLength={120}
        required
        data-autofocus
      />
      <Field
        label={periodicity === "ANUAL" ? "Monto del año" : "Monto del mes"}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        error={errors.amount}
        inputMode="decimal"
        autoComplete="off"
        placeholder="1200.00"
        icon={<span className="field__currency">$</span>}
        hint={perMonth ? `Se reparte en 12 meses: ${formatMoney(perMonth)} cada mes.` : undefined}
        required
      />
      {amountChanged && (
        <Notice tone="warn" title="El nuevo monto se aplica también a los meses pasados">
          Cada gasto guarda un solo monto y periodicidad: los meses anteriores en que estuvo vigente
          se calculan con el valor nuevo.
        </Notice>
      )}
      <div className="form-grid">
        <Field
          label="Cuenta desde"
          type="date"
          value={startsOn}
          onChange={(e) => setStartsOn(e.target.value)}
          error={errors.startsOn}
          required
        />
        <Field
          label="Hasta (opcional)"
          type="date"
          value={endsOn}
          min={startsOn || undefined}
          onChange={(e) => setEndsOn(e.target.value)}
          error={errors.endsOn}
          hint="Déjalo vacío si sigue vigente."
        />
      </div>
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          {expense ? "Guardar cambios" : "Crear gasto"}
        </Button>
      </div>
    </form>
  );
}
