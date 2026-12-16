import type { IngredientDto, PurchaseUnit } from "@costeo/shared";
import { type FormEvent, useState } from "react";
import { Button, Field, Notice, Select } from "../../components";
import {
  hasAtMostDecimals,
  isPositiveDecimal,
  normalizeDecimalInput,
  previewPurchaseUnitCost,
} from "../../lib/decimal";
import { describeError, fieldErrors, isStatus } from "../../lib/errors";
import { formatUnitCost, todayIso, unitLabel } from "../../lib/format";
import { type PurchaseResult, registerPurchase } from "./api";
import { PURCHASE_UNIT_NAMES, purchaseUnitsFor } from "./labels";

interface PurchaseFormProps {
  ingredient: IngredientDto;
  onSaved: (result: PurchaseResult) => void;
  /** Reactivar el ingrediente cuando la API responde 409 por estar desactivado (BR-45). */
  onReactivate: () => void;
}

type Errors = Partial<
  Record<"quantity" | "totalPrice" | "purchasedAt" | "supplier" | "unit", string>
>;

/**
 * Registrar una compra (O2). Antes de guardar muestra el costo por unidad
 * base que saldrá (BR-05), calculado con decimales exactos solo como vista
 * previa; el valor oficial es el que devuelve la API.
 */
export function PurchaseForm({ ingredient, onSaved, onReactivate }: PurchaseFormProps) {
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<PurchaseUnit>(ingredient.defaultPurchaseUnit);
  const [totalPrice, setTotalPrice] = useState("");
  const [purchasedAt, setPurchasedAt] = useState(todayIso());
  const [supplier, setSupplier] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<{ message: string; inactive: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const preview = previewPurchaseUnitCost(totalPrice, quantity, unit);
  const base = unitLabel(ingredient.baseUnit);

  const validate = (): Errors => {
    const next: Errors = {};
    if (!isPositiveDecimal(quantity)) next.quantity = "Escribe cuánto compraste (mayor que 0).";
    else if (!hasAtMostDecimals(quantity, 3)) next.quantity = "Usa como máximo 3 decimales.";
    if (!isPositiveDecimal(totalPrice))
      next.totalPrice = "Escribe cuánto pagaste en total (mayor que 0).";
    else if (!hasAtMostDecimals(totalPrice, 2))
      next.totalPrice = "Usa como máximo 2 decimales (centavos).";
    if (!purchasedAt) next.purchasedAt = "Elige la fecha de la compra.";
    else if (purchasedAt > todayIso()) next.purchasedAt = "La fecha no puede ser futura.";
    return next;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const result = await registerPurchase(ingredient.id, {
        purchasedAt,
        quantity: normalizeDecimalInput(quantity),
        unit,
        totalPrice: normalizeDecimalInput(totalPrice),
        ...(supplier.trim() ? { supplier: supplier.trim() } : {}),
      });
      setQuantity("");
      setTotalPrice("");
      setSupplier("");
      onSaved(result);
    } catch (error) {
      const byField = fieldErrors(error);
      setErrors(byField as Errors);
      if (Object.keys(byField).length === 0) {
        setFormError({ message: describeError(error), inactive: isStatus(error, 409) });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Registrar compra">
      {formError && (
        <Notice
          tone="bad"
          role="alert"
          title={
            formError.inactive ? "Este ingrediente está desactivado" : "No se registró la compra"
          }
          action={
            formError.inactive ? (
              <Button size="sm" variant="secondary" onClick={onReactivate}>
                Reactivar
              </Button>
            ) : undefined
          }
        >
          {formError.inactive
            ? "Para registrar compras, primero reactívalo. Su historial sigue intacto."
            : formError.message}
        </Notice>
      )}
      <div className="form-grid form-grid--qty">
        <Field
          label="Cantidad"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          error={errors.quantity}
          inputMode="decimal"
          autoComplete="off"
          placeholder="5"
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
        label="Total pagado"
        value={totalPrice}
        onChange={(e) => setTotalPrice(e.target.value)}
        error={errors.totalPrice}
        inputMode="decimal"
        autoComplete="off"
        placeholder="47.50"
        icon={<span className="field__currency">$</span>}
        hint="Lo que dice la factura, sin dividir."
        required
      />

      <output className="purchase-preview" aria-live="polite">
        {preview ? (
          <>
            <span className="purchase-preview__label">Te sale a</span>
            <span className="purchase-preview__value tabular">
              {formatUnitCost(preview)}
              <span className="unit-suffix"> por {base}</span>
            </span>
          </>
        ) : (
          <span className="purchase-preview__label">
            Escribe cantidad y total para ver el costo por {base}.
          </span>
        )}
      </output>

      <div className="form-grid">
        <Field
          label="Fecha"
          type="date"
          value={purchasedAt}
          max={todayIso()}
          onChange={(e) => setPurchasedAt(e.target.value)}
          error={errors.purchasedAt}
          required
        />
        <Field
          label="Proveedor (opcional)"
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          error={errors.supplier}
          autoComplete="off"
          maxLength={120}
        />
      </div>
      <div className="form-actions">
        <Button type="submit" loading={saving}>
          Registrar compra
        </Button>
      </div>
    </form>
  );
}
