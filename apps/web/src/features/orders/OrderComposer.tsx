import { MAX_PORTIONS, type OrderDto } from "@costeo/shared";
import Decimal from "decimal.js";
import { Minus, Plus, Search, X } from "lucide-react";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ErrorState, Field, Notice, Skeleton } from "../../components";
import { splitFieldErrors } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import type { PricedDish } from "../dishes/api";
import { addOrderLines, createOrder, listOrderableDishes } from "./api";
import { explainOrderError, OrderErrorNotice, type OrderProblem } from "./OrderErrorNotice";

interface OrderComposerProps {
  /** Sin orden: se toma una nueva; con orden: se le agregan platos. */
  order?: OrderDto;
  onSaved: (order: OrderDto) => void;
  onCancel: () => void;
}

/** Sin tildes ni mayúsculas, para buscar "pure" y encontrar "Puré". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Tomar una orden (DESIGN.md §4, flujo 5): mesa, tocar los platos en la
 * cuadrícula y ajustar las porciones con +/−. Solo se ofrecen platos activos
 * con costo completo (BR-36); los demás se cuentan aparte con el porqué. Las
 * líneas quedan *Tomadas*: todavía no descuentan inventario.
 */
export function OrderComposer({ order, onSaved, onCancel }: OrderComposerProps) {
  const dishes = useResource((signal) => listOrderableDishes(signal), []);
  const [tableLabel, setTableLabel] = useState("");
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Map<string, number>>(new Map());
  const [tableError, setTableError] = useState<string | undefined>();
  const [problem, setProblem] = useState<OrderProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const ticketRef = useRef<HTMLElement>(null);

  const byId = useMemo(
    () => new Map((dishes.data?.orderable ?? []).map((d) => [d.id, d])),
    [dishes.data],
  );
  const visible = useMemo(() => {
    const all = dishes.data?.orderable ?? [];
    const q = fold(query.trim());
    if (!q) return all;
    return all.filter((d) => fold(d.name).includes(q) || fold(d.category).includes(q));
  }, [dishes.data, query]);

  const entries = [...cart.entries()].flatMap(([id, portions]) => {
    const dish = byId.get(id);
    return dish ? [{ dish, portions }] : [];
  });
  const portionsTotal = entries.reduce((sum, e) => sum + e.portions, 0);
  const estimate = entries
    .reduce((sum, e) => sum.plus(new Decimal(e.dish.salePrice).times(e.portions)), new Decimal(0))
    .toFixed(2);

  const setPortions = (id: string, portions: number) => {
    setCart((prev) => {
      const next = new Map(prev);
      if (portions <= 0) next.delete(id);
      else next.set(id, Math.min(portions, MAX_PORTIONS));
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    if (!order && tableLabel.trim() === "") {
      setTableError("Escribe la mesa o un nombre para la orden.");
      return;
    }
    setTableError(undefined);
    if (entries.length === 0) {
      setProblem({ title: "Agrega al menos un plato", items: [] });
      return;
    }
    const lines = entries.map((e) => ({ dishId: e.dish.id, portions: e.portions }));
    setSaving(true);
    try {
      onSaved(
        order
          ? await addOrderLines(order.number, lines)
          : await createOrder(tableLabel.trim(), lines),
      );
    } catch (error) {
      const { byField } = splitFieldErrors(error, { tableLabel: "tableLabel" });
      if (byField.tableLabel) setTableError(byField.tableLabel);
      setProblem(explainOrderError(error, order ? "agregaron los platos" : "guardó la orden"));
    } finally {
      setSaving(false);
    }
  };

  if (dishes.loading && !dishes.data) {
    return (
      <div aria-busy="true" className="page">
        <Skeleton height="44px" />
        <Skeleton height="240px" />
      </div>
    );
  }
  if (dishes.error != null && !dishes.data) {
    return (
      <ErrorState
        title="No pudimos cargar los platos"
        message="Sin la carta no se puede tomar la orden."
        onRetry={dishes.reload}
      />
    );
  }

  const hidden = dishes.data?.hidden.length ?? 0;

  return (
    <form className="composer" onSubmit={submit} noValidate aria-label="Platos de la orden">
      <div className="composer__menu">
        {!order && (
          <Field
            label="Mesa"
            value={tableLabel}
            onChange={(e) => setTableLabel(e.target.value)}
            error={tableError}
            maxLength={40}
            autoComplete="off"
            placeholder="Mesa 4, Barra, Para llevar…"
            required
          />
        )}
        <Field
          label="Buscar plato"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          placeholder="Nombre o categoría"
          suffix={<Search size={16} aria-hidden="true" />}
        />
        {visible.length === 0 ? (
          <p className="list-empty">
            {byId.size === 0
              ? "No hay platos listos para vender."
              : `Ningún plato coincide con «${query}».`}
          </p>
        ) : (
          <ul className="dish-grid" aria-label="Carta">
            {visible.map((dish) => (
              <DishTile
                key={dish.id}
                dish={dish}
                portions={cart.get(dish.id) ?? 0}
                onAdd={() => setPortions(dish.id, (cart.get(dish.id) ?? 0) + 1)}
              />
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <p className="form-note">
            {hidden === 1
              ? "1 plato no aparece porque está desactivado o le falta costo."
              : `${hidden} platos no aparecen porque están desactivados o les falta costo.`}{" "}
            <Link to="/dishes">Revisar platos</Link>
          </p>
        )}
        {entries.length > 0 && (
          <div className="composer__bar">
            <span>
              {portionsTotal} {portionsTotal === 1 ? "porción" : "porciones"} ·{" "}
              <span className="tabular">{formatMoney(estimate)}</span>
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() =>
                ticketRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" })
              }
            >
              Ver orden
            </Button>
          </div>
        )}
      </div>

      <section className="composer__ticket" aria-label="La orden" ref={ticketRef}>
        <h2 className="panel__title">{order ? `Agregar a la orden #${order.number}` : "Orden"}</h2>
        {problem && <OrderErrorNotice problem={problem} />}
        {entries.length === 0 ? (
          <p className="panel__empty">Toca un plato de la carta para agregarlo.</p>
        ) : (
          <ul className="ticket">
            {entries.map(({ dish, portions }) => (
              <li key={dish.id} className="ticket__line">
                <span className="ticket__name">{dish.name}</span>
                <span className="stepper">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={<Minus size={16} />}
                    aria-label={`Una porción menos de ${dish.name}`}
                    onClick={() => setPortions(dish.id, portions - 1)}
                  />
                  <output
                    className="stepper__value tabular"
                    aria-label={`Porciones de ${dish.name}`}
                  >
                    {portions}
                  </output>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={<Plus size={16} />}
                    aria-label={`Una porción más de ${dish.name}`}
                    disabled={portions >= MAX_PORTIONS}
                    onClick={() => setPortions(dish.id, portions + 1)}
                  />
                </span>
                <span className="ticket__amount tabular">
                  {formatMoney(new Decimal(dish.salePrice).times(portions).toFixed(2))}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={<X size={16} />}
                  aria-label={`Quitar ${dish.name}`}
                  onClick={() => setPortions(dish.id, 0)}
                />
              </li>
            ))}
          </ul>
        )}
        <dl className="ticket__total">
          <dt>
            {portionsTotal} {portionsTotal === 1 ? "porción" : "porciones"} · sin impuesto
          </dt>
          <dd className="tabular">{formatMoney(estimate)}</dd>
        </dl>
        <Notice tone="info" title="Todavía no se descuenta nada">
          Las líneas quedan tomadas: se pueden cancelar sin costo hasta pasarlas a cocina.
        </Notice>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            {order ? "Agregar platos" : "Guardar orden"}
          </Button>
        </div>
      </section>
    </form>
  );
}

function DishTile({
  dish,
  portions,
  onAdd,
}: {
  dish: PricedDish;
  portions: number;
  onAdd: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`dish-tile${portions > 0 ? " dish-tile--picked" : ""}`}
        onClick={onAdd}
        aria-label={`Agregar ${dish.name}, ${formatMoney(dish.salePrice)}${portions > 0 ? `, llevas ${portions}` : ""}`}
      >
        <span className="dish-tile__name">{dish.name}</span>
        <span className="dish-tile__meta">{dish.category}</span>
        <span className="dish-tile__price tabular">{formatMoney(dish.salePrice)}</span>
        {portions > 0 && (
          <span className="dish-tile__count tabular" aria-hidden="true">
            {portions}
          </span>
        )}
      </button>
    </li>
  );
}
