import type { DishLineDto } from "@costeo/shared";
import { ListChecks, Pencil, Power } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Badge,
  Button,
  ErrorState,
  Notice,
  PageHeader,
  Skeleton,
  useToast,
} from "../../components";
import { Decimal } from "../../lib/decimal";
import { describeError, isStatus } from "../../lib/errors";
import {
  formatMargin,
  formatMoney,
  formatQuantity,
  formatUnitCost,
  formatWastePct,
  unitLabel,
} from "../../lib/format";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { type DishDetail, getDish, hasPricing, updateDish } from "./api";
import { DishFormDialog } from "./DishFormDialog";
import { MarginStatus } from "./MarginStatus";
import "./dishes.css";

/**
 * Detalle del plato (O1): la respuesta primero (cuánto cuesta, a cuánto se
 * vende y cuánto deja) y debajo de dónde sale el costo, línea por línea.
 */
export function DishDetailPage() {
  const { id = "" } = useParams();
  const dish = useResource((signal) => getDish(id, signal), [id]);

  if (dish.loading && !dish.data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton width="45%" height="32px" />
        <Skeleton height="180px" />
        <Skeleton lines={5} />
      </div>
    );
  }

  if (!dish.data) {
    return (
      <div className="page">
        <PageHeader title="Plato" back={{ to: "/dishes", label: "Platos" }} />
        <ErrorState
          title="No pudimos abrir este plato"
          message={describeError(dish.error)}
          onRetry={isStatus(dish.error, 404) ? undefined : dish.reload}
        />
      </div>
    );
  }

  return <DishDetailView dish={dish.data} onChange={dish.setData} />;
}

function DishDetailView({
  dish,
  onChange,
}: {
  dish: DishDetail;
  onChange: (dish: DishDetail) => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const canEditDish = usePermission("sale_pricing", "write");
  const canEditRecipe = usePermission("recipes", "write");
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);

  const recipePath = `/dishes/${dish.id}/recipe`;
  const hasRecipe = dish.lines.length > 0;

  const setActive = async (active: boolean) => {
    setWorking(true);
    setActivationError(null);
    try {
      const updated = await updateDish(dish.id, { active });
      onChange(updated);
      toast(
        "success",
        active ? `${dish.name} ya está a la venta` : `${dish.name} salió de la venta`,
      );
    } catch (error) {
      if (isStatus(error, 422)) {
        setActivationError(
          "Primero arma su receta: un plato sin ingredientes no se puede poner a la venta, porque no sabríamos cuánto te cuesta.",
        );
      } else {
        toast("error", "No se pudo cambiar el estado", describeError(error));
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/dishes", label: "Platos" }}
        title={dish.name}
        meta={
          <>
            <Badge variant="neutral">{dish.category}</Badge>
            {dish.active ? (
              <Badge variant="ok">A la venta</Badge>
            ) : (
              <Badge variant="neutral">No está a la venta</Badge>
            )}
          </>
        }
        actions={
          <>
            {canEditRecipe && (
              <Button icon={<ListChecks size={16} />} onClick={() => navigate(recipePath)}>
                {hasRecipe ? "Editar receta" : "Armar receta"}
              </Button>
            )}
            {canEditDish && hasPricing(dish) && (
              <Button
                variant="secondary"
                icon={<Pencil size={16} />}
                onClick={() => setEditing(true)}
              >
                Nombre y precio
              </Button>
            )}
            {canEditDish && dish.active && (
              <Button
                variant="ghost"
                icon={<Power size={16} />}
                onClick={() => setActive(false)}
                loading={working}
              >
                Quitar de la venta
              </Button>
            )}
          </>
        }
      />

      {activationError && (
        <Notice
          tone="bad"
          role="alert"
          title="No se pudo poner a la venta"
          action={
            canEditRecipe ? (
              <Button size="sm" variant="secondary" onClick={() => navigate(recipePath)}>
                Armar receta
              </Button>
            ) : undefined
          }
        >
          {activationError}
        </Notice>
      )}

      {!dish.active && canEditDish && !activationError && (
        <Notice
          tone="info"
          title="Este plato no está a la venta"
          action={
            <Button size="sm" variant="secondary" onClick={() => setActive(true)} loading={working}>
              Ponerlo a la venta
            </Button>
          }
        >
          {hasRecipe
            ? "Su receta está lista. Cuando lo pongas a la venta se podrá ordenar."
            : "Los platos nacen fuera de la venta hasta tener receta."}
        </Notice>
      )}

      {dish.costStatus === "INCOMPLETO" && dish.missing.length > 0 && (
        <Notice tone="warn" title="Costo incompleto: faltan precios">
          <p>
            No mostramos un costo inventado. Registra una compra de{" "}
            {dish.missing.map((m, i) => (
              <span key={m.ingredientId}>
                {i > 0 && (i === dish.missing.length - 1 ? " y " : ", ")}
                <Link to={`/ingredients/${m.ingredientId}`}>{m.name}</Link>
              </span>
            ))}{" "}
            y el costo aparecerá solo.
          </p>
        </Notice>
      )}

      <DishAccount dish={dish} />

      <section className="panel" aria-labelledby="breakdown-title">
        <div className="panel__heading">
          <h2 id="breakdown-title" className="panel__title">
            De dónde sale el costo
          </h2>
          {hasRecipe && (
            <p className="panel__hint">Por porción, del ingrediente que más pesa al que menos.</p>
          )}
        </div>
        {hasRecipe ? (
          <Breakdown dish={dish} />
        ) : (
          <div className="panel__empty-block">
            <p className="panel__empty">
              Este plato aún no tiene receta. Agrega sus ingredientes con la cantidad limpia por
              porción y verás su costo al instante.
            </p>
            {canEditRecipe && (
              <Button onClick={() => navigate(recipePath)} icon={<ListChecks size={16} />}>
                Armar receta
              </Button>
            )}
          </div>
        )}
      </section>

      {hasPricing(dish) && (
        <DishFormDialog
          open={editing}
          dish={dish}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            onChange(updated);
            toast("success", "Cambios guardados", marginToastDetail(updated));
          }}
        />
      )}
    </div>
  );
}

function marginToastDetail(dish: DishDetail): string | undefined {
  if (!hasPricing(dish) || dish.margin === null) return undefined;
  return `Ahora te deja ${formatMargin(dish.margin)} por porción.`;
}

/**
 * La cuenta del plato, como en la libreta: precio − costo = lo que te deja,
 * con doble raya bajo el resultado. INVENTARIO solo ve el costo (BR-42).
 */
function DishAccount({ dish }: { dish: DishDetail }) {
  if (!hasPricing(dish)) {
    return (
      <section className="account account--cost-only" aria-label="Costo del plato">
        <p className="account__label">Te cuesta cada porción</p>
        <p className="account__big tabular">
          {dish.cost === null ? (
            <span className="account__missing">Incompleto</span>
          ) : (
            formatMoney(dish.cost)
          )}
        </p>
        <p className="account__note">
          {dish.lines.length} {dish.lines.length === 1 ? "ingrediente" : "ingredientes"} en la
          receta · con precios vigentes y merma
        </p>
      </section>
    );
  }

  const complete = dish.cost !== null && dish.margin !== null && dish.grossProfit !== null;
  const negative = complete && dish.grossProfit?.startsWith("-");

  return (
    <section
      className={`account ${dish.belowMinMargin ? "account--alert" : ""}`}
      aria-label="Cuenta del plato"
    >
      <dl className="account__ledger">
        <div className="account__row">
          <dt>Lo vendes a</dt>
          <dd className="tabular">{formatMoney(dish.salePrice)}</dd>
        </div>
        <div className="account__row">
          <dt>Te cuesta</dt>
          <dd className="tabular">
            {dish.cost === null ? (
              <span className="account__missing">incompleto</span>
            ) : (
              <>
                <span className="account__op" aria-hidden="true">
                  −{" "}
                </span>
                {formatMoney(dish.cost)}
              </>
            )}
          </dd>
        </div>
        <div className="account__row account__row--total">
          <dt>{negative ? "Pierdes" : "Te deja"}</dt>
          <dd className="tabular">
            {complete && dish.grossProfit ? formatMoney(dish.grossProfit) : "—"}
          </dd>
        </div>
      </dl>
      <div className="account__verdict">
        <p className="account__margin tabular">
          {dish.margin !== null ? formatMargin(dish.margin) : "—"}
          <span className="account__margin-label">de margen</span>
        </p>
        <MarginStatus
          margin={dish.margin}
          minMargin={dish.minMargin}
          belowMinMargin={dish.belowMinMargin}
        />
        <p className="account__note">
          {dish.suggestedPrice
            ? dish.belowMinMargin
              ? `Para llegar a tu mínimo de ${formatWastePct(dish.minMargin)}, cóbralo al menos a ${formatMoney(dish.suggestedPrice)}.`
              : `Para no bajar de tu mínimo de ${formatWastePct(dish.minMargin)}, no lo vendas a menos de ${formatMoney(dish.suggestedPrice)}.`
            : `Tu margen mínimo es ${formatWastePct(dish.minMargin)}. Con el costo completo te sugerimos un precio.`}
        </p>
      </div>
    </section>
  );
}

function Breakdown({ dish }: { dish: DishDetail }) {
  const lines = [...dish.lines].sort(compareLines);
  return (
    <div className="breakdown">
      <table className="breakdown__table">
        <caption className="sr-only">Costo de cada ingrediente por porción</caption>
        <thead>
          <tr>
            <th scope="col">Ingrediente</th>
            <th scope="col" className="num">
              Cantidad
            </th>
            <th scope="col" className="num">
              Costo con merma
            </th>
            <th scope="col" className="num">
              Costo
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <BreakdownRow key={line.ingredientId} line={line} total={dish.cost} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Costo por porción
            </th>
            <td className="num tabular">
              {dish.cost === null ? (
                <span className="account__missing">incompleto</span>
              ) : (
                formatMoney(dish.cost)
              )}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function BreakdownRow({ line, total }: { line: DishLineDto; total: string | null }) {
  // Participación en el costo, en decimal exacto (BR-02); solo se convierte a
  // texto para el ancho de la barra y la etiqueta.
  const share =
    line.lineCost !== null && total !== null && new Decimal(total).gt(0)
      ? new Decimal(line.lineCost).div(total).mul(100).toDecimalPlaces(0)
      : null;
  const unit = unitLabel(line.baseUnit);
  return (
    <tr className={line.lineCost === null ? "breakdown__row--missing" : undefined}>
      <th scope="row">
        <Link to={`/ingredients/${line.ingredientId}`} className="breakdown__name">
          {line.name}
        </Link>
        {share !== null && (
          <span className="breakdown__share">
            <span className="breakdown__bar" aria-hidden="true">
              <span style={{ width: `${Decimal.max(share, 1).toFixed(0)}%` }} />
            </span>
            <span className="breakdown__share-text tabular">
              {share.toFixed(0)}&nbsp;% del costo
            </span>
          </span>
        )}
      </th>
      <td className="num tabular" data-label="Cantidad">
        {formatQuantity(line.netQuantity, line.baseUnit)}
      </td>
      <td className="num" data-label="Costo con merma">
        {line.effectiveUnitCost === null ? (
          <Badge variant="warn">Sin precio</Badge>
        ) : (
          <span className="cell-stack">
            <span className="tabular">
              {formatUnitCost(line.effectiveUnitCost)}
              <span className="unit-suffix"> / {unit}</span>
            </span>
            <span className="cell-stack__sub">
              {line.wasteOrigin === "SIN_DEFINIR"
                ? "merma sin definir"
                : `merma ${formatWastePct(line.wastePct)}`}
            </span>
          </span>
        )}
      </td>
      <td className="num tabular breakdown__cost" data-label="Costo">
        {line.lineCost === null ? "—" : formatMoney(line.lineCost)}
      </td>
    </tr>
  );
}

/** Primero las líneas sin precio (piden acción), luego de mayor a menor costo. */
function compareLines(a: DishLineDto, b: DishLineDto): number {
  if (a.lineCost === null && b.lineCost === null) return a.name.localeCompare(b.name, "es");
  if (a.lineCost === null) return -1;
  if (b.lineCost === null) return 1;
  return new Decimal(b.lineCost).cmp(a.lineCost) || a.name.localeCompare(b.name, "es");
}
