import type { InventoryItemDto, StockStatus } from "@costeo/shared";
import { Search, Warehouse } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Badge,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  RefreshError,
  Table,
  TableSkeleton,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatQuantity } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { listInventory } from "./api";
import { STATUS_LABEL } from "./labels";
import "./inventory.css";

type Filter = "ALL" | StockStatus;

const FILTER_LABELS: Record<Filter, string> = {
  ALL: "Todos",
  SIN_STOCK: "Sin stock",
  BAJO: "Stock bajo",
  OK: "Suficiente",
};

/** Sin tildes ni mayúsculas, para que "limon" encuentre "Limón". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function StatusBadge({ status }: { status: StockStatus }) {
  const variant = status === "SIN_STOCK" ? "bad" : status === "BAJO" ? "warn" : "ok";
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

/**
 * Inventario (S2): cuánto hay de cada ingrediente frente a su mínimo. Lo que
 * pide acción (sin stock, stock bajo) sube resaltado y el resumen de arriba
 * dice cuántos son. El stock es la suma de los movimientos (BR-20); el
 * detalle de cada ingrediente trae su kardex y el registro de mermas y ajustes.
 */
export function InventoryPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const inventory = useResource(
    (signal) => listInventory(filter === "ALL" ? undefined : filter, signal),
    [filter],
    // Al cambiar de filtro la tabla y los contadores se quedan hasta que llegue lo nuevo.
    { keepPrevious: true },
  );

  // Atajo de escritorio: "/" enfoca el buscador (DESIGN.md, heurística de flexibilidad).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable='true'], dialog");
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const summary = inventory.data?.summary;
  const counts: Record<Filter, number> = {
    ALL: summary ? summary.ok + summary.low + summary.empty : 0,
    SIN_STOCK: summary?.empty ?? 0,
    BAJO: summary?.low ?? 0,
    OK: summary?.ok ?? 0,
  };

  const visible = useMemo(() => {
    const q = fold(query.trim());
    return (inventory.data?.items ?? []).filter(
      (item) => q === "" || fold(item.name).includes(q) || fold(item.category).includes(q),
    );
  }, [inventory.data, query]);

  const loaded = inventory.data !== undefined;

  return (
    <div className="page">
      <PageHeader
        title="Inventario"
        description={
          summary ? describe(counts) : "Cuánto tienes de cada ingrediente y qué se está acabando."
        }
      />

      {inventory.loading && !loaded && <TableSkeleton rows={6} cols={4} />}

      {inventory.error != null && !loaded && (
        <ErrorState
          title="No pudimos cargar el inventario"
          message={describeError(inventory.error)}
          onRetry={inventory.reload}
        />
      )}

      {inventory.error != null && loaded && (
        <RefreshError error={inventory.error} what="el inventario" onRetry={inventory.reload} />
      )}

      {loaded && counts.ALL === 0 && (
        <EmptyState
          icon={<Warehouse />}
          title="Aún no hay ingredientes con inventario"
          description="El stock nace con la primera compra de cada ingrediente."
          actionLabel="Ir a Ingredientes"
          onAction={() => {
            navigate("/ingredients");
          }}
        />
      )}

      {loaded && counts.ALL > 0 && (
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
                  disabled={key !== "ALL" && key !== filter && counts[key] === 0}
                >
                  {FILTER_LABELS[key]}
                  <span className="filter-chip__count tabular">{counts[key]}</span>
                </button>
              ))}
            </fieldset>
          </div>

          <p className="sr-only" aria-live="polite">
            {visible.length} ingredientes en la lista
          </p>

          {visible.length === 0 ? (
            <div className="list-empty">
              <p>
                Ningún ingrediente coincide
                {query.trim() ? ` con «${query.trim()}»` : " con este filtro"}.
              </p>
            </div>
          ) : (
            <Table
              caption="Stock de cada ingrediente frente a su mínimo"
              data={visible}
              rowKey={(item) => item.ingredientId}
              rowClassName={rowClass}
              columns={[
                {
                  key: "name",
                  header: "Ingrediente",
                  render: (item) => (
                    <div className="cell-title">
                      <Link to={`/inventory/${item.ingredientId}`} className="cell-title__link">
                        {item.name}
                      </Link>
                      <span className="cell-title__sub">{item.category}</span>
                    </div>
                  ),
                },
                {
                  key: "stock",
                  header: "Stock",
                  align: "right",
                  render: (item) => (
                    <span className="tabular stock-figure">
                      {formatQuantity(item.stock, item.baseUnit)}
                    </span>
                  ),
                },
                {
                  key: "min",
                  header: "Mínimo",
                  align: "right",
                  render: (item) => (
                    <span className="tabular text-secondary">
                      {formatQuantity(item.minStock, item.baseUnit)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  header: "Estado",
                  render: (item) => <StatusBadge status={item.status} />,
                },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}

function rowClass(item: InventoryItemDto): string | undefined {
  if (item.status === "SIN_STOCK") return "row--stock-empty";
  if (item.status === "BAJO") return "row--stock-low";
  return undefined;
}

function describe(counts: Record<Filter, number>): string {
  if (counts.ALL === 0) return "Todavía no hay ingredientes.";
  const parts = [`${counts.ALL} ${counts.ALL === 1 ? "ingrediente" : "ingredientes"}`];
  if (counts.SIN_STOCK > 0) parts.push(`${counts.SIN_STOCK} sin stock`);
  if (counts.BAJO > 0) parts.push(`${counts.BAJO} con stock bajo`);
  if (parts.length === 1) parts.push("todos por encima de su mínimo");
  return parts.join(" · ");
}
