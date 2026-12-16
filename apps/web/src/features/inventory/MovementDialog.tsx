import type {
  BaseUnit,
  ManualMovementType,
  MovementRegistration,
  PurchaseUnit,
} from "@costeo/shared";
import { type FormEvent, useState } from "react";
import { Button, Dialog, Field, Notice, Select } from "../../components";
import { ApiRequestError } from "../../lib/api";
import { hasAtMostDecimals, isPositiveDecimal, normalizeDecimalInput } from "../../lib/decimal";
import { describeError, fieldErrors, isStatus } from "../../lib/errors";
import { formatQuantity, unitLabel } from "../../lib/format";
import { PURCHASE_UNIT_NAMES, purchaseUnitsFor } from "../ingredients/labels";
import { registerMovement } from "./api";
import { previewStockAfter } from "./preview";

/** Lo que la persona quiere hacer, en sus palabras (BR-20). */
export type MovementKind = "MERMA" | "AJUSTE_SUMA" | "AJUSTE_RESTA";

const KIND_OPTIONS: { value: MovementKind; label: string }[] = [
  { value: "MERMA", label: "Merma: se perdió o se dañó" },
  { value: "AJUSTE_RESTA", label: "Ajuste: en el conteo falta" },
  { value: "AJUSTE_SUMA", label: "Ajuste: en el conteo sobra" },
];

interface MovementDialogProps {
  open: boolean;
  onClose: () => void;
  ingredient: { id: string; name: string; baseUnit: BaseUnit; stock: string };
  /** Tipo con el que se abre el diálogo. */
  initialKind: MovementKind;
  onSaved: (result: MovementRegistration) => void;
  /** Reactivar el ingrediente cuando la API responde 409 por estar desactivado (BR-45). */
  onReactivate: () => void;
}

type Errors = Partial<Record<"quantity" | "reason" | "unit", string>>;

type FormError =
  | { kind: "stock"; ingredient: string; required: string; available: string; unit: BaseUnit }
  | { kind: "inactive" }
  | { kind: "other"; message: string };

/**
 * Registrar una merma o un ajuste de conteo (BR-20). La cantidad se escribe
 * siempre en positivo y el sentido lo da el tipo, para que nadie tenga que
 * pensar en signos. Antes de guardar muestra cuánto quedará (decimal exacto,
 * solo como estimación) y, si no alcanza, lo dice con palabras de cocina; la
 * API rechaza igual cualquier movimiento que dejaría el stock bajo 0 (BR-21b).
 */
export function MovementDialog({
  open,
  onClose,
  ingredient,
  initialKind,
  onSaved,
  onReactivate,
}: MovementDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Registrar movimiento de ${ingredient.name}`}
      description="Las compras suman solas y las salidas por preparación se descuentan al pasar a cocina. Aquí va lo demás."
    >
      {open && (
        <MovementForm
          key={`${ingredient.id}-${initialKind}`}
          ingredient={ingredient}
          initialKind={initialKind}
          onCancel={onClose}
          onSaved={onSaved}
          onReactivate={onReactivate}
        />
      )}
    </Dialog>
  );
}

function MovementForm({
  ingredient,
  initialKind,
  onCancel,
  onSaved,
  onReactivate,
}: Omit<MovementDialogProps, "open" | "onClose"> & { onCancel: () => void }) {
  const [kind, setKind] = useState<MovementKind>(initialKind);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<PurchaseUnit>(ingredient.baseUnit);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<FormError | null>(null);
  const [saving, setSaving] = useState(false);

  const isAdjustment = kind !== "MERMA";
  const subtracts = kind !== "AJUSTE_SUMA";
  const base = unitLabel(ingredient.baseUnit);
  const after = previewStockAfter(ingredient.stock, quantity, unit, subtracts ? -1 : 1);
  const short = after?.startsWith("-") ?? false;

  const validate = (): Errors => {
    const next: Errors = {};
    if (!isPositiveDecimal(quantity)) next.quantity = "Escribe cuánto (mayor que 0, sin signo).";
    else if (!hasAtMostDecimals(quantity, 3)) next.quantity = "Usa como máximo 3 decimales.";
    if (isAdjustment && reason.trim() === "") {
      next.reason = "Cuenta qué pasó: un ajuste siempre lleva su motivo.";
    }
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    const type: ManualMovementType = isAdjustment ? "AJUSTE" : "SALIDA_MERMA";
    const amount = normalizeDecimalInput(quantity);
    try {
      const result = await registerMovement({
        ingredientId: ingredient.id,
        type,
        // El signo del ajuste lo da el tipo elegido, no el teclado.
        quantity: type === "AJUSTE" && subtracts ? `-${amount}` : amount,
        unit,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      onSaved(result);
    } catch (error) {
      const byField = fieldErrors(error);
      setErrors(byField as Errors);
      if (Object.keys(byField).length === 0) setFormError(toFormError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Registrar movimiento">
      {formError?.kind === "stock" && (
        <Notice tone="bad" role="alert" title="No alcanza el stock: no se guardó nada">
          Hay {formatQuantity(formError.available, formError.unit)} de {formError.ingredient} y este
          movimiento sacaría {formatQuantity(formError.required, formError.unit)}. El inventario no
          puede quedar en negativo: revisa la cantidad o cuenta de nuevo lo que hay.
        </Notice>
      )}
      {formError?.kind === "inactive" && (
        <Notice
          tone="bad"
          role="alert"
          title="Este ingrediente está desactivado"
          action={
            <Button size="sm" variant="secondary" onClick={onReactivate}>
              Reactivar
            </Button>
          }
        >
          Para registrar movimientos, primero reactívalo. Su historial sigue intacto.
        </Notice>
      )}
      {formError?.kind === "other" && (
        <Notice tone="bad" role="alert" title="No se registró el movimiento">
          {formError.message}
        </Notice>
      )}

      <Select
        label="¿Qué pasó?"
        value={kind}
        onChange={(e) => setKind(e.target.value as MovementKind)}
        options={KIND_OPTIONS}
      />
      <div className="form-grid form-grid--qty">
        <Field
          label="Cantidad"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          error={errors.quantity}
          inputMode="decimal"
          autoComplete="off"
          placeholder="150"
          data-autofocus
          required
        />
        <Select
          label="Unidad"
          value={unit}
          onChange={(e) => setUnit(e.target.value as PurchaseUnit)}
          error={errors.unit}
          options={purchaseUnitsFor(ingredient.baseUnit).map((u) => ({
            value: u,
            label: PURCHASE_UNIT_NAMES[u],
          }))}
        />
      </div>
      <Field
        label={isAdjustment ? "Motivo" : "Motivo (opcional)"}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={errors.reason}
        autoComplete="off"
        maxLength={200}
        placeholder={isAdjustment ? "Conteo físico del lunes" : "Se cayó, se venció…"}
        required={isAdjustment}
      />

      <output className="stock-preview" aria-live="polite">
        <span className="stock-preview__label">Stock ahora</span>
        <span className="stock-preview__value tabular">
          {formatQuantity(ingredient.stock, ingredient.baseUnit)}
        </span>
        <span className="stock-preview__label">Quedaría en</span>
        <span
          className={`stock-preview__value tabular${short ? " stock-preview__value--bad" : ""}`}
        >
          {after === null ? (
            <span className="stock-preview__hint">Escribe la cantidad</span>
          ) : short ? (
            `No alcanza: faltarían ${formatQuantity(after.slice(1), ingredient.baseUnit)}`
          ) : (
            formatQuantity(after, ingredient.baseUnit)
          )}
        </span>
        <span className="stock-preview__hint">
          Estimado en {base}; el valor oficial lo da el servidor.
        </span>
      </output>

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          {isAdjustment ? "Registrar ajuste" : "Registrar merma"}
        </Button>
      </div>
    </form>
  );
}

function toFormError(error: unknown): FormError {
  if (error instanceof ApiRequestError && error.status === 422) {
    const detail = error.details?.find((d) => d.rule === "BR-21b");
    if (detail) {
      return {
        kind: "stock",
        ingredient: String(detail.ingredient ?? ""),
        required: String(detail.required ?? ""),
        available: String(detail.available ?? ""),
        unit: detail.unit as BaseUnit,
      };
    }
  }
  if (isStatus(error, 409)) return { kind: "inactive" };
  return { kind: "other", message: describeError(error) };
}
