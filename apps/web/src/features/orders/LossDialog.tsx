import type { ManualLossReason, OrderDto, OrderLineDto } from "@costeo/shared";
import { type FormEvent, useState } from "react";
import { Button, Dialog, Field, Notice, Select } from "../../components";
import { describeError, splitFieldErrors } from "../../lib/errors";
import { markLineLost } from "./api";
import { MANUAL_LOSS_OPTIONS } from "./labels";

interface LossDialogProps {
  orderNumber: number;
  /** Línea en cocina a marcar; null cierra el diálogo. */
  line: OrderLineDto | null;
  onClose: () => void;
  onSaved: (order: OrderDto) => void;
}

/**
 * Marcar pérdida (BR-21a, BR-38b): el plato ya se preparó, así que el
 * inventario no vuelve. El motivo es obligatorio; "Otro" pide contar qué pasó.
 */
export function LossDialog({ orderNumber, line, onClose, onSaved }: LossDialogProps) {
  return (
    <Dialog
      open={line !== null}
      onClose={onClose}
      title={line ? `Marcar pérdida: ${line.name}` : "Marcar pérdida"}
      description="El plato ya salió de cocina: lo que se usó no vuelve al inventario y cuenta como pérdida del mes."
    >
      {line && (
        <LossForm
          key={line.id}
          orderNumber={orderNumber}
          line={line}
          onCancel={onClose}
          onSaved={onSaved}
        />
      )}
    </Dialog>
  );
}

function LossForm({
  orderNumber,
  line,
  onCancel,
  onSaved,
}: {
  orderNumber: number;
  line: OrderLineDto;
  onCancel: () => void;
  onSaved: (order: OrderDto) => void;
}) {
  const [reason, setReason] = useState<ManualLossReason>("CLIENTE_SE_FUE");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; note?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (reason === "OTRO" && note.trim() === "") {
      setErrors({ note: "Cuenta qué pasó: con «Otro motivo» la nota es obligatoria." });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      onSaved(await markLineLost(orderNumber, line.id, reason, note.trim() || undefined));
    } catch (error) {
      const { byField, rest } = splitFieldErrors(error, { reason: "reason", note: "note" });
      setErrors(byField);
      setFormError(rest ?? (Object.keys(byField).length === 0 ? describeError(error) : null));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Marcar pérdida">
      {formError && (
        <Notice tone="bad" role="alert" title="No se marcó la pérdida">
          {formError}
        </Notice>
      )}
      <Select
        label="¿Qué pasó?"
        value={reason}
        onChange={(e) => setReason(e.target.value as ManualLossReason)}
        options={MANUAL_LOSS_OPTIONS}
        error={errors.reason}
        data-autofocus
      />
      <Field
        label={reason === "OTRO" ? "Nota" : "Nota (opcional)"}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={errors.note}
        maxLength={200}
        autoComplete="off"
        placeholder="Se le cayó al mesero, pidió otro punto…"
        required={reason === "OTRO"}
      />
      <p className="form-note">
        {line.portions} {line.portions === 1 ? "porción" : "porciones"} de {line.name}.
      </p>
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Volver
        </Button>
        <Button type="submit" variant="danger" loading={saving}>
          Marcar pérdida
        </Button>
      </div>
    </form>
  );
}
