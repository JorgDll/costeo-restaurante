import {
  BASE_UNITS,
  type BaseUnit,
  type IngredientCreateInput,
  type IngredientDto,
  type IngredientUpdateInput,
  type PurchaseUnit,
  type WasteReference,
} from "@costeo/shared";
import { type FormEvent, useEffect, useState } from "react";
import { Button, Dialog, Field, Notice, Select } from "../../components";
import { hasAtMostDecimals, normalizeDecimalInput } from "../../lib/decimal";
import { describeError, isStatus, splitFieldErrors } from "../../lib/errors";
import { BASE_UNIT_NAMES, formatWastePct, unitLabel } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import {
  createIngredient,
  type IngredientUpdateResult,
  listWasteReferences,
  updateIngredient,
} from "./api";
import {
  defaultPurchaseUnitFor,
  PURCHASE_UNIT_NAMES,
  purchaseUnitsFor,
  WASTE_ORIGIN_LABEL,
} from "./labels";

interface IngredientFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Si viene, el formulario edita ese ingrediente; si no, crea uno nuevo. */
  ingredient?: IngredientDto;
  onSaved: (result: IngredientUpdateResult) => void;
}

type Errors = Partial<Record<"name" | "category" | "minStock" | "wastePct" | "form", string>>;

const WASTE_PCT = /^\d{1,2}(\.\d{1,2})?$/;
const MIN_STOCK = /^\d{1,9}(\.\d{1,3})?$/;

/**
 * Crear o editar un ingrediente. La merma se puede tomar de la tabla de
 * referencia (prellena el %, BR-11) o escribir a mano (queda "ajustada por tu
 * cocina"); la unidad base no se edita y solo se ofrecen unidades de compra
 * de su familia (BR-04).
 */
export function IngredientFormDialog({
  open,
  onClose,
  ingredient,
  onSaved,
}: IngredientFormDialogProps) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      title={ingredient ? `Editar ${ingredient.name}` : "Nuevo ingrediente"}
      description={
        ingredient
          ? "Los cambios de merma recalculan al instante los platos que lo usan."
          : "Lo mínimo para empezar a costear. El precio llega con la primera compra."
      }
    >
      {open && (
        <IngredientForm
          key={ingredient?.id ?? "new"}
          ingredient={ingredient}
          onCancel={onClose}
          onSaved={onSaved}
          onDirty={() => setDirty(true)}
        />
      )}
    </Dialog>
  );
}

function IngredientForm({
  ingredient,
  onCancel,
  onSaved,
  onDirty,
}: {
  ingredient?: IngredientDto;
  onCancel: () => void;
  onSaved: (result: IngredientUpdateResult) => void;
  /** El usuario cambió algo: cerrar con Esc pedirá confirmación. */
  onDirty: () => void;
}) {
  const references = useResource((signal) => listWasteReferences(signal), []);
  const [name, setName] = useState(ingredient?.name ?? "");
  const [category, setCategory] = useState(ingredient?.category ?? "");
  const [baseUnit, setBaseUnit] = useState<BaseUnit>(ingredient?.baseUnit ?? "G");
  const [purchaseUnit, setPurchaseUnit] = useState<PurchaseUnit>(
    ingredient?.defaultPurchaseUnit ?? "KG",
  );
  const [minStock, setMinStock] = useState(ingredient ? trimZeros(ingredient.minStock) : "");
  const [referenceKey, setReferenceKey] = useState(ingredient?.wasteReferenceKey ?? "");
  const [wastePct, setWastePct] = useState(
    ingredient && ingredient.wasteOrigin !== "SIN_DEFINIR" ? trimZeros(ingredient.wastePct) : "",
  );
  const [wasteTouched, setWasteTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const compatibleRefs = (references.data ?? []).filter(
    (ref) => ref.baseUnit === null || ref.baseUnit === baseUnit,
  );
  const selectedRef = compatibleRefs.find((ref) => ref.key === referenceKey);

  const chooseReference = (key: string) => {
    setReferenceKey(key);
    const ref = compatibleRefs.find((r) => r.key === key);
    if (ref?.wastePct != null) {
      setWastePct(trimZeros(ref.wastePct));
      setWasteTouched(false);
    } else if (ref) {
      setWastePct("");
      setWasteTouched(true);
    }
    setErrors((e) => ({ ...e, wastePct: undefined }));
  };

  const changeBaseUnit = (unit: BaseUnit) => {
    setBaseUnit(unit);
    setPurchaseUnit(defaultPurchaseUnitFor(unit));
    const current = (references.data ?? []).find((r) => r.key === referenceKey);
    if (current && current.baseUnit !== null && current.baseUnit !== unit) {
      setReferenceKey("");
    }
  };

  const validate = (): Errors => {
    const next: Errors = {};
    if (!name.trim()) next.name = "Escribe el nombre del ingrediente.";
    if (!category.trim()) next.category = "Escribe una categoría, por ejemplo Verduras o Carnes.";
    const stock = normalizeDecimalInput(minStock || "0");
    if (!MIN_STOCK.test(stock) || !hasAtMostDecimals(stock, 3)) {
      next.minStock = "Escribe una cantidad sin signo, con hasta 3 decimales.";
    }
    const pct = normalizeDecimalInput(wastePct);
    if (selectedRef && selectedRef.wastePct === null && pct === "") {
      next.wastePct = "Esta referencia no trae un porcentaje: escribe el de tu cocina.";
    } else if (pct !== "" && !WASTE_PCT.test(pct)) {
      next.wastePct = "La merma va de 0 a 99.99 %, con hasta 2 decimales.";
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
      const result = ingredient
        ? await saveChanges(ingredient)
        : await createIngredient(buildCreate());
      onSaved(result);
    } catch (error) {
      if (isStatus(error, 409)) {
        setErrors({ name: describeError(error) });
        return;
      }
      const { byField, rest } = splitFieldErrors<keyof Errors>(error, {
        name: "name",
        category: "category",
        minStock: "minStock",
        wastePct: "wastePct",
        wasteReferenceKey: "wastePct",
      });
      setErrors({ ...byField, form: rest });
    } finally {
      setSaving(false);
    }
  };

  const buildCreate = (): IngredientCreateInput => {
    const pct = normalizeDecimalInput(wastePct);
    return {
      name: name.trim(),
      category: category.trim(),
      baseUnit,
      defaultPurchaseUnit: purchaseUnit,
      minStock: normalizeDecimalInput(minStock || "0"),
      ...(referenceKey ? { wasteReferenceKey: referenceKey } : {}),
      ...((wasteTouched || !referenceKey) && pct !== "" ? { wastePct: pct } : {}),
    };
  };

  const saveChanges = async (current: IngredientDto): Promise<IngredientUpdateResult> => {
    const input: IngredientUpdateInput = {};
    if (name.trim() !== current.name) input.name = name.trim();
    if (category.trim() !== current.category) input.category = category.trim();
    if (purchaseUnit !== current.defaultPurchaseUnit) input.defaultPurchaseUnit = purchaseUnit;
    const stock = normalizeDecimalInput(minStock || "0");
    if (trimZeros(stock) !== trimZeros(current.minStock)) input.minStock = stock;
    const pct = normalizeDecimalInput(wastePct || "0");
    const refChanged = referenceKey !== (current.wasteReferenceKey ?? "") && referenceKey !== "";
    const pctChanged = trimZeros(pct) !== trimZeros(current.wastePct);
    if (refChanged && !wasteTouched) {
      input.wasteReferenceKey = referenceKey;
    } else if (wasteTouched && pctChanged) {
      input.wastePct = pct;
    }
    if (Object.keys(input).length === 0) return current;
    return updateIngredient(current.id, input);
  };

  const originHint = ingredient
    ? `Ahora: ${WASTE_ORIGIN_LABEL[ingredient.wasteOrigin].toLowerCase()} (${formatWastePct(ingredient.wastePct)}).`
    : undefined;

  return (
    <form className="form-stack" onSubmit={submit} onChange={onDirty} noValidate>
      {errors.form && (
        <Notice tone="bad" title="No se pudo guardar" role="alert">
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
        hint="Verduras, Carnes, Granos…"
        autoComplete="off"
        maxLength={120}
        required
      />
      <div className="form-grid">
        <Select
          label="Se mide en"
          value={baseUnit}
          onChange={(e) => changeBaseUnit(e.target.value as BaseUnit)}
          options={BASE_UNITS.map((unit) => ({ value: unit, label: BASE_UNIT_NAMES[unit] }))}
          disabled={Boolean(ingredient)}
          hint={
            ingredient
              ? "No se cambia: dejaría mal el stock y las compras."
              : "Recetas y stock usan esta unidad."
          }
        />
        <Select
          label="Se compra en"
          value={purchaseUnit}
          onChange={(e) => setPurchaseUnit(e.target.value as PurchaseUnit)}
          options={purchaseUnitsFor(baseUnit).map((unit) => ({
            value: unit,
            label: PURCHASE_UNIT_NAMES[unit],
          }))}
        />
      </div>
      <Field
        label={`Stock mínimo (${unitLabel(baseUnit)})`}
        value={minStock}
        onChange={(e) => setMinStock(e.target.value)}
        error={errors.minStock}
        hint="Te avisamos cuando quede esto o menos. Déjalo vacío si no aplica."
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
      />

      <fieldset className="form-fieldset">
        <legend className="form-fieldset__legend">Merma al limpiar en crudo</legend>
        <p className="form-fieldset__help">
          Lo que se bota antes de cocinar: cáscara, semillas, huesos, recortes. Para medirla, pesa
          antes y después de limpiar: merma = (bruto − limpio) ÷ bruto × 100.
        </p>
        <Select
          label="Tomar el valor de referencia de"
          value={referenceKey}
          onChange={(e) => chooseReference(e.target.value)}
          options={[
            { value: "", label: references.loading ? "Cargando la tabla…" : "Ninguna referencia" },
            ...compatibleRefs.map((ref) => ({ value: ref.key, label: referenceLabel(ref) })),
          ]}
          hint={
            references.error
              ? "No se pudo cargar la tabla de referencia; puedes escribir el % a mano."
              : selectedRef
                ? `Fuente: ${selectedRef.source}. Es un punto de partida: ajústalo con tu propia prueba.`
                : undefined
          }
        />
        <Field
          label="Merma (%)"
          value={wastePct}
          onChange={(e) => {
            setWastePct(e.target.value);
            setWasteTouched(true);
          }}
          error={errors.wastePct}
          hint={
            wasteTouched && wastePct !== ""
              ? "Quedará como ajustada por tu cocina."
              : (originHint ?? "Vacío = merma sin definir (cuenta como 0 % y se marca).")
          }
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
        />
      </fieldset>

      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={saving}>
          {ingredient ? "Guardar cambios" : "Crear ingrediente"}
        </Button>
      </div>
    </form>
  );
}

function referenceLabel(ref: WasteReference): string {
  return ref.wastePct === null
    ? `${ref.name} · sin %`
    : `${ref.name} · ${formatWastePct(ref.wastePct)}`;
}

/** "12.00" → "12", "250.500" → "250.5" (para prellenar campos sin ceros de relleno). */
function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}
