import type { DishUpdateInput } from "@costeo/shared";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Dialog, Field, Notice } from "../../components";
import { hasAtMostDecimals, isPositiveDecimal, normalizeDecimalInput } from "../../lib/decimal";
import { describeError, isStatus, splitFieldErrors } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { createDish, type DishDetail, updateDish } from "./api";

interface DishFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Si viene, edita nombre, categoría y precio de ese plato; si no, crea uno. */
  dish?: DishDetail & { salePrice: string };
  onSaved: (dish: DishDetail) => void;
}

type Errors = Partial<Record<"name" | "category" | "salePrice" | "form", string>>;

/**
 * Crear un plato o editar su nombre, categoría y precio de venta (BR-16).
 * Un plato nuevo nace fuera de la venta hasta tener receta (BR-12).
 */
export function DishFormDialog({ open, onClose, dish, onSaved }: DishFormDialogProps) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      title={dish ? `Editar ${dish.name}` : "Nuevo plato"}
      description={
        dish
          ? "El margen se recalcula con el nuevo precio en cuanto guardes."
          : "Después armas su receta y ves al instante cuánto te cuesta y cuánto te deja."
      }
    >
      {open && (
        <DishForm
          key={dish?.id ?? "new"}
          dish={dish}
          onCancel={onClose}
          onSaved={onSaved}
          onDirty={() => setDirty(true)}
        />
      )}
    </Dialog>
  );
}

function DishForm({
  dish,
  onCancel,
  onSaved,
  onDirty,
}: {
  dish?: DishDetail & { salePrice: string };
  onCancel: () => void;
  onSaved: (dish: DishDetail) => void;
  /** El usuario cambió algo: cerrar con Esc pedirá confirmación. */
  onDirty: () => void;
}) {
  const [name, setName] = useState(dish?.name ?? "");
  const [category, setCategory] = useState(dish?.category ?? "");
  const [salePrice, setSalePrice] = useState(dish?.salePrice ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Escribe el nombre del plato.";
    if (!category.trim()) next.category = "Escribe una categoría, por ejemplo Platos fuertes.";
    if (!isPositiveDecimal(salePrice)) next.salePrice = "Escribe el precio de venta (mayor que 0).";
    else if (!hasAtMostDecimals(salePrice, 2)) next.salePrice = "Usa como máximo 2 decimales.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const price = normalizeDecimalInput(salePrice);
      if (dish) {
        const input: DishUpdateInput = {};
        if (name.trim() !== dish.name) input.name = name.trim();
        if (category.trim() !== dish.category) input.category = category.trim();
        if (price !== dish.salePrice) input.salePrice = price;
        onSaved(Object.keys(input).length === 0 ? dish : await updateDish(dish.id, input));
      } else {
        onSaved(
          await createDish({ name: name.trim(), category: category.trim(), salePrice: price }),
        );
      }
    } catch (error) {
      if (isStatus(error, 409)) {
        setErrors({ name: describeError(error) });
        return;
      }
      const { byField, rest } = splitFieldErrors<keyof Errors>(error, {
        name: "name",
        category: "category",
        salePrice: "salePrice",
      });
      setErrors({ ...byField, form: rest });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} onChange={onDirty} noValidate>
      {errors.form && (
        <Notice tone="bad" role="alert" title="No se pudo guardar">
          {errors.form}
        </Notice>
      )}
      <Field
        label="Nombre"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        autoComplete="off"
        maxLength={120}
        required
        data-autofocus
      />
      <Field
        label="Categoría"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        error={errors.category}
        hint="Entradas, Platos fuertes, Postres…"
        autoComplete="off"
        maxLength={120}
        required
      />
      <Field
        label="Precio de venta, sin impuesto"
        value={salePrice}
        onChange={(e) => setSalePrice(e.target.value)}
        error={errors.salePrice}
        icon={<span className="field__currency">$</span>}
        hint={
          dish?.suggestedPrice
            ? `Para llegar a tu margen mínimo cobra al menos ${formatMoney(dish.suggestedPrice)}.`
            : "Lo que paga el cliente por una porción."
        }
        inputMode="decimal"
        autoComplete="off"
        placeholder="7.50"
        required
      />
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          {dish ? "Guardar cambios" : "Crear y armar receta"}
        </Button>
      </div>
    </form>
  );
}
