import type { IngredientDto } from "@costeo/shared";
import { ListPlus, X } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Badge,
  Button,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Skeleton,
  useToast,
} from "../../components";
import {
  Decimal,
  hasAtMostDecimals,
  isPositiveDecimal,
  normalizeDecimalInput,
  previewMargin,
  previewRecipe,
} from "../../lib/decimal";
import { cleanRuleMessage, describeError, isStatus } from "../../lib/errors";
import {
  formatMargin,
  formatMoney,
  formatUnitCost,
  formatWastePct,
  unitLabel,
} from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { listAllIngredients } from "../ingredients/api";
import { type DishDetail, getDish, hasPricing, replaceRecipe } from "./api";
import { IngredientPicker } from "./IngredientPicker";
import { MarginStatus } from "./MarginStatus";
import "./dishes.css";

interface EditorLine {
  ingredientId: string;
  quantity: string;
}

/**
 * Editor de receta (O1, BR-12): ingredientes con su cantidad neta, limpia y
 * en crudo, para una porción. El costo y el margen se estiman en vivo con
 * decimales exactos a partir de los costos efectivos que da la API; al
 * guardar, la API calcula el valor oficial (BR-13, BR-14).
 */
export function RecipeEditorPage() {
  const { id = "" } = useParams();
  const data = useResource(
    async (signal) => {
      const [dish, ingredients] = await Promise.all([
        getDish(id, signal),
        listAllIngredients(signal),
      ]);
      return { dish, ingredients };
    },
    [id],
  );

  if (data.loading && !data.data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton width="50%" height="32px" />
        <Skeleton height="48px" />
        <Skeleton lines={6} />
      </div>
    );
  }

  if (!data.data) {
    return (
      <div className="page">
        <PageHeader title="Receta" back={{ to: `/dishes/${id}`, label: "Volver al plato" }} />
        <ErrorState
          title="No pudimos abrir la receta"
          message={describeError(data.error)}
          onRetry={isStatus(data.error, 404) ? undefined : data.reload}
        />
      </div>
    );
  }

  return <RecipeEditor dish={data.data.dish} ingredients={data.data.ingredients} />;
}

function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

function RecipeEditor({ dish, ingredients }: { dish: DishDetail; ingredients: IngredientDto[] }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const [lines, setLines] = useState<EditorLine[]>(() =>
    dish.lines.map((l) => ({ ingredientId: l.ingredientId, quantity: trimZeros(l.netQuantity) })),
  );
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const available = ingredients.filter(
    (ing) => ing.active && !lines.some((l) => l.ingredientId === ing.id),
  );

  const effectiveCost = (ingredientId: string): string | null => {
    const fromCatalog = byId.get(ingredientId)?.effectiveUnitCost;
    if (fromCatalog !== undefined) return fromCatalog;
    return dish.lines.find((l) => l.ingredientId === ingredientId)?.effectiveUnitCost ?? null;
  };

  const previewLines = lines.map((l) => ({
    quantity: l.quantity,
    effectiveUnitCost: effectiveCost(l.ingredientId),
    savedLineCost: savedLineCost(dish, l),
  }));
  const estimated = previewRecipe(previewLines);
  // Sin cambios respecto a lo guardado: se muestra el costo oficial tal cual.
  const unchanged =
    lines.length === dish.lines.length && previewLines.every((l) => l.savedLineCost != null);
  const preview = unchanged ? { ...estimated, cost: dish.cost } : estimated;
  const pricing = hasPricing(dish) ? dish : null;
  const margin =
    pricing && preview.cost !== null
      ? previewMargin(pricing.salePrice, preview.cost, pricing.minMargin)
      : null;

  const add = (ingredient: IngredientDto) => {
    setLines((prev) => [...prev, { ingredientId: ingredient.id, quantity: "" }]);
    setFormError(null);
    // El campo de cantidad recién agregado recibe el foco (reconocer antes que recordar).
    requestAnimationFrame(() => {
      document.getElementById(`qty-${ingredient.id}`)?.focus();
    });
  };

  const remove = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
    setLineErrors({});
  };

  const setQuantity = (index: number, quantity: string) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, quantity } : l)));
    setLineErrors((prev) => {
      const { [index]: _, ...rest } = prev;
      return rest;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (lines.length === 0) {
      setFormError("La receta necesita al menos un ingrediente.");
      return;
    }
    const errors: Record<number, string> = {};
    lines.forEach((line, index) => {
      if (!isPositiveDecimal(line.quantity)) errors[index] = "Escribe una cantidad mayor que 0.";
      else if (!hasAtMostDecimals(line.quantity, 3)) errors[index] = "Usa como máximo 3 decimales.";
    });
    setLineErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      const saved = await replaceRecipe(
        dish.id,
        lines.map((line) => ({
          ingredientId: line.ingredientId,
          quantity: normalizeDecimalInput(line.quantity),
          unit: byId.get(line.ingredientId)?.baseUnit ?? lineBaseUnit(dish, line.ingredientId),
        })),
      );
      toast(
        "success",
        "Receta guardada",
        saved.cost === null
          ? "El costo queda incompleto hasta que registres los precios que faltan."
          : `Cuesta ${formatMoney(saved.cost)} por porción.`,
      );
      navigate(`/dishes/${dish.id}`);
    } catch (error) {
      // 400 (datos inválidos) y 409 (ingrediente desactivado) pueden señalar
      // la línea en `details[].path`: el error se muestra junto a ella.
      const fromApi: Record<number, string> = {};
      const unmatched: string[] = [];
      if (isStatus(error, 400) || isStatus(error, 409)) {
        for (const detail of error.details ?? []) {
          const match = detail.path?.match(/^lines\.(\d+)(?:\.|$)/);
          const message = cleanRuleMessage(detail.message);
          if (match) fromApi[Number(match[1])] ??= message;
          else unmatched.push(message);
        }
      }
      setLineErrors(fromApi);
      if (isStatus(error, 409)) {
        setFormError(
          `${describeError(error)} Quita de la receta los ingredientes desactivados o reactívalos.`,
        );
      } else if (Object.keys(fromApi).length === 0) {
        setFormError(describeError(error));
      } else {
        setFormError(unmatched.length > 0 ? unmatched.join(" ") : null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="page recipe" onSubmit={submit} noValidate>
      <PageHeader
        back={{ to: `/dishes/${dish.id}`, label: dish.name }}
        title={`Receta de ${dish.name}`}
        description="Cantidad limpia y en crudo para una porción: ya sin cáscara, huesos ni recortes. La merma de cada ingrediente se suma sola al costo."
      />

      {formError && (
        <Notice tone="bad" role="alert" title="No se guardó la receta">
          {formError}
        </Notice>
      )}

      <section className="panel" aria-labelledby="lines-title">
        <h2 id="lines-title" className="sr-only">
          Ingredientes de la receta
        </h2>
        <IngredientPicker options={available} onSelect={add} />

        {lines.length === 0 ? (
          <div className="recipe__empty">
            <ListPlus size={28} aria-hidden="true" />
            <p>Busca el primer ingrediente arriba. Empieza por el principal: la carne, el arroz.</p>
          </div>
        ) : (
          <ol className="recipe__lines">
            {lines.map((line, index) => {
              const ing = byId.get(line.ingredientId);
              const fallback = dish.lines.find((l) => l.ingredientId === line.ingredientId);
              const name = ing?.name ?? fallback?.name ?? "Ingrediente";
              const baseUnit = ing?.baseUnit ?? fallback?.baseUnit ?? "G";
              const unitCost = effectiveCost(line.ingredientId);
              const wastePct = ing?.wastePct ?? fallback?.wastePct ?? "0";
              const inactive = ing ? !ing.active : false;
              const lineCost = preview.lineCosts[index];
              return (
                <li key={line.ingredientId} className="recipe__line">
                  <div className="recipe__line-name">
                    <span className="recipe__line-title">{name}</span>
                    <span className="recipe__line-meta">
                      {unitCost === null ? (
                        <Badge variant="warn">Sin precio</Badge>
                      ) : (
                        <span className="tabular">
                          {formatUnitCost(unitCost)}/{unitLabel(baseUnit)}
                        </span>
                      )}
                      <span>· merma {formatWastePct(wastePct)}</span>
                      {inactive && <Badge variant="bad">Desactivado</Badge>}
                    </span>
                  </div>
                  <Field
                    id={`qty-${line.ingredientId}`}
                    label={`Cantidad de ${name} por porción, en ${unitLabel(baseUnit)}`}
                    className="recipe__qty"
                    value={line.quantity}
                    onChange={(e) => setQuantity(index, e.target.value)}
                    error={lineErrors[index]}
                    suffix={unitLabel(baseUnit)}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                  />
                  <output
                    className="recipe__line-cost tabular"
                    aria-label={`Costo estimado de ${name}`}
                  >
                    {unitCost === null ? (
                      <Link to={`/ingredients/${line.ingredientId}`} className="recipe__price-link">
                        Registrar precio
                      </Link>
                    ) : lineCost == null ? (
                      "—"
                    ) : (
                      formatMoney(lineCost)
                    )}
                  </output>
                  <button
                    type="button"
                    className="recipe__remove"
                    onClick={() => remove(index)}
                    aria-label={`Quitar ${name} de la receta`}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="recipe__bar">
        <div className="recipe__bar-figures" aria-live="polite">
          <p className="recipe__bar-cost">
            <span className="recipe__bar-label">Costo estimado</span>
            <span className="tabular recipe__bar-value">
              {preview.incomplete
                ? "Incompleto"
                : preview.cost === null
                  ? "—"
                  : formatMoney(preview.cost)}
            </span>
          </p>
          {pricing && (
            <p className="recipe__bar-margin">
              <span className="recipe__bar-label">Te deja, a {formatMoney(pricing.salePrice)}</span>
              <span className="recipe__bar-margin-value">
                <span className="tabular recipe__bar-value">
                  {margin ? formatMargin(margin.margin) : "—"}
                </span>
                {margin && (
                  <MarginStatus
                    margin={margin.margin}
                    minMargin={pricing.minMargin}
                    belowMinMargin={margin.belowMinMargin}
                  />
                )}
              </span>
            </p>
          )}
        </div>
        <p className="recipe__bar-note">
          {preview.incomplete
            ? "Hay ingredientes sin precio: el costo se completa cuando registres su compra."
            : "Estimado mientras editas; el costo oficial se calcula al guardar."}
        </p>
        <div className="recipe__bar-actions">
          <Button type="button" variant="secondary" onClick={() => navigate(`/dishes/${dish.id}`)}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Guardar receta
          </Button>
        </div>
      </div>
    </form>
  );
}

/** El costo de línea que dio la API, si la cantidad sigue igual a la guardada. */
function savedLineCost(dish: DishDetail, line: EditorLine): string | null {
  const saved = dish.lines.find((l) => l.ingredientId === line.ingredientId);
  if (!saved || saved.lineCost === null) return null;
  const typed = normalizeDecimalInput(line.quantity);
  if (!isPositiveDecimal(typed)) return null;
  return new Decimal(typed).eq(saved.netQuantity) ? saved.lineCost : null;
}

function lineBaseUnit(dish: DishDetail, ingredientId: string) {
  return dish.lines.find((l) => l.ingredientId === ingredientId)?.baseUnit ?? "G";
}
