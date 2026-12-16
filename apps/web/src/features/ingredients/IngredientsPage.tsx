import { type IngredientDto, isPositiveDecimalString } from "@costeo/shared";
import { Package, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  RefreshError,
  Table,
  TableSkeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatQuantity, formatUnitCost, formatWastePct, unitLabel } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { listAllIngredients } from "./api";
import { IngredientFormDialog } from "./IngredientFormDialog";
import { WASTE_ORIGIN_LABEL } from "./labels";
import "./ingredients.css";

type Filter = "all" | "missingPrice" | "lowStock" | "inactive";

const FILTER_LABELS: Record<Filter, string> = {
  all: "Todos",
  missingPrice: "Sin precio",
  lowStock: "Stock bajo",
  inactive: "Desactivados",
};

function matchesFilter(ing: IngredientDto, filter: Filter): boolean {
  switch (filter) {
    case "missingPrice":
      return ing.active && ing.missingPrice;
    case "lowStock":
      return ing.active && ing.belowMinStock;
    case "inactive":
      return !ing.active;
    default:
      return true;
  }
}

/** Sin tildes ni mayúsculas, para que "limon" encuentre "Limón". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Lista de ingredientes (S1): costo vigente, merma con su origen y stock, con
 * las banderas que piden acción (sin precio, stock bajo). La conclusión va
 * arriba: cuántos faltan por costear y cuántos se están acabando.
 */
export function IngredientsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const ingredients = useResource((signal) => listAllIngredients(signal), []);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Atajo de escritorio: "/" enfoca el buscador (DESIGN.md, heurística de flexibilidad).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable='true'], dialog");
      const modified = event.ctrlKey || event.altKey || event.metaKey;
      if (event.key === "/" && !typing && !modified) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const all = ingredients.data ?? [];
  const counts = useMemo(
    () => ({
      all: all.length,
      missingPrice: all.filter((i) => matchesFilter(i, "missingPrice")).length,
      lowStock: all.filter((i) => matchesFilter(i, "lowStock")).length,
      inactive: all.filter((i) => matchesFilter(i, "inactive")).length,
    }),
    [all],
  );

  const visible = useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      (ing) =>
        matchesFilter(ing, filter) &&
        (q === "" || fold(ing.name).includes(q) || fold(ing.category).includes(q)),
    );
  }, [all, query, filter]);

  const summary = ingredients.data
    ? summarize(counts)
    : "Tus insumos con su precio vigente y su stock.";

  return (
    <div className="page">
      <PageHeader
        title="Ingredientes"
        description={summary}
        actions={
          <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
            Nuevo ingrediente
          </Button>
        }
      />

      {ingredients.loading && !ingredients.data && <TableSkeleton rows={6} cols={4} />}

      {ingredients.error != null && !ingredients.data && (
        <ErrorState
          title="No pudimos cargar los ingredientes"
          message={describeError(ingredients.error)}
          onRetry={ingredients.reload}
        />
      )}

      {ingredients.error != null && ingredients.data && (
        <RefreshError
          error={ingredients.error}
          what="la lista de ingredientes"
          onRetry={ingredients.reload}
        />
      )}

      {ingredients.data && all.length === 0 && (
        <EmptyState
          icon={<Package />}
          title="Registra tu primer ingrediente"
          description="Empieza por los que más usas: carne, arroz, aceite. Con su primera compra ya sabrás cuánto te cuesta cada gramo."
          actionLabel="Nuevo ingrediente"
          onAction={() => setCreating(true)}
        />
      )}

      {ingredients.data && all.length > 0 && (
        <>
          <div className="list-toolbar">
            <Field
              ref={searchRef}
              type="search"
              label="Buscar"
              placeholder="Nombre o categoría"
              icon={<Search size={16} />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="list-toolbar__search"
              autoComplete="off"
              aria-keyshortcuts="/"
            />
            <fieldset className="filter-chips">
              <legend className="sr-only">Mostrar</legend>
              {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className="filter-chip"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  disabled={key !== "all" && counts[key] === 0}
                >
                  {FILTER_LABELS[key]}
                  <span className="filter-chip__count tabular">{counts[key]}</span>
                </button>
              ))}
            </fieldset>
          </div>

          <p className="sr-only" aria-live="polite">
            {visible.length} de {all.length} ingredientes
          </p>

          {visible.length === 0 ? (
            <div className="list-empty">
              <p>
                Ningún ingrediente coincide
                {query.trim() ? ` con «${query.trim()}»` : " con este filtro"}.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Ver todos
              </Button>
            </div>
          ) : (
            <Table
              caption="Ingredientes con su costo vigente, merma y stock"
              data={visible}
              rowKey={(ing) => ing.id}
              rowClassName={(ing) => (ing.active ? undefined : "row--inactive")}
              columns={[
                {
                  key: "name",
                  header: "Ingrediente",
                  render: (ing) => (
                    <div className="cell-title">
                      <Link to={`/ingredients/${ing.id}`} className="cell-title__link">
                        {ing.name}
                      </Link>
                      <span className="cell-title__sub">
                        {ing.category}
                        {!ing.active && <Badge variant="neutral">Desactivado</Badge>}
                      </span>
                    </div>
                  ),
                },
                {
                  key: "cost",
                  header: "Costo vigente",
                  align: "right",
                  render: (ing) =>
                    ing.currentUnitCost === null ? (
                      <Badge variant="warn">Sin precio</Badge>
                    ) : (
                      <span className="tabular">
                        {formatUnitCost(ing.currentUnitCost)}
                        <span className="unit-suffix"> / {unitLabel(ing.baseUnit)}</span>
                      </span>
                    ),
                },
                {
                  key: "waste",
                  header: "Merma",
                  align: "right",
                  render: (ing) =>
                    ing.wasteOrigin === "SIN_DEFINIR" ? (
                      <Badge variant="neutral">Sin definir</Badge>
                    ) : (
                      <span className="cell-stack">
                        <span className="tabular">{formatWastePct(ing.wastePct)}</span>
                        <span className="cell-stack__sub">
                          {ing.wasteOrigin === "REFERENCIA" ? "referencia" : "tu cocina"}
                        </span>
                      </span>
                    ),
                },
                {
                  key: "stock",
                  header: "Stock",
                  align: "right",
                  render: (ing) => (
                    <span className="cell-stack">
                      <span className="tabular">{formatQuantity(ing.stock, ing.baseUnit)}</span>
                      {ing.belowMinStock && ing.active ? (
                        <Badge variant="bad">Stock bajo</Badge>
                      ) : (
                        isPositiveDecimalString(ing.minStock) && (
                          <span className="cell-stack__sub tabular">
                            mín. {formatQuantity(ing.minStock, ing.baseUnit)}
                          </span>
                        )
                      )}
                    </span>
                  ),
                },
              ]}
            />
          )}
        </>
      )}

      <IngredientFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(created) => {
          setCreating(false);
          toast(
            "success",
            `${created.name} creado`,
            `Merma: ${WASTE_ORIGIN_LABEL[created.wasteOrigin].toLowerCase()}. Registra su primera compra para tener su costo.`,
          );
          navigate(`/ingredients/${created.id}`);
        }}
      />
    </div>
  );
}

function summarize(counts: { all: number; missingPrice: number; lowStock: number }): string {
  if (counts.all === 0) return "Todavía no hay ingredientes.";
  const parts = [`${counts.all} ${counts.all === 1 ? "ingrediente" : "ingredientes"}`];
  if (counts.missingPrice > 0) parts.push(`${counts.missingPrice} sin precio`);
  if (counts.lowStock > 0) {
    parts.push(`${counts.lowStock} con stock bajo`);
  }
  if (parts.length === 1) parts.push("todos con precio y stock al día");
  return parts.join(" · ");
}
