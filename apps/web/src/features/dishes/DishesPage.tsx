import type { DishSort } from "@costeo/shared";
import { ChefHat, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  RefreshError,
  Select,
  Table,
  TableSkeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatMargin, formatMoney, formatWastePct } from "../../lib/format";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { type Dish, hasPricing, listDishes } from "./api";
import { DishFormDialog } from "./DishFormDialog";
import { MarginStatus } from "./MarginStatus";
import "./dishes.css";

const SORT_OPTIONS: { value: DishSort; label: string }[] = [
  { value: "margin:asc", label: "Menor margen primero" },
  { value: "margin:desc", label: "Mayor margen primero" },
  { value: "name:asc", label: "Nombre (A–Z)" },
];

/**
 * Lista de platos (S1, AC-S1-10). Para quien ve precios (ADMIN) se ordena
 * por margen, del que menos deja al que más, y resalta los que están bajo el
 * mínimo y los de costo incompleto. INVENTARIO ve el costo y el estado del
 * costeo, sin precio ni margen (BR-42), ordenado por nombre.
 */
export function DishesPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const seesPricing = usePermission("sale_pricing", "read");
  const canCreate = usePermission("sale_pricing", "write");
  const [sort, setSort] = useState<DishSort>(seesPricing ? "margin:asc" : "name:asc");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const dishes = useResource(
    (signal) => listDishes({ sort: seesPricing ? sort : "name:asc", q: debounced }, signal),
    [sort, debounced, seesPricing],
    { keepPrevious: true },
  );

  const rows = dishes.data ?? [];
  const searching = debounced.trim() !== "";

  return (
    <div className="page">
      <PageHeader
        title="Platos"
        description={summarize(rows, seesPricing, searching)}
        actions={
          canCreate ? (
            <Button icon={<Plus size={16} />} onClick={() => setCreating(true)}>
              Nuevo plato
            </Button>
          ) : undefined
        }
      />

      {(rows.length > 0 || searching) && (
        <div className="list-toolbar">
          <Field
            type="search"
            label="Buscar"
            placeholder="Nombre del plato"
            icon={<Search size={16} />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="list-toolbar__search"
            autoComplete="off"
          />
          {seesPricing && (
            <Select
              label="Ordenar"
              value={sort}
              onChange={(e) => setSort(e.target.value as DishSort)}
              options={SORT_OPTIONS}
              className="list-toolbar__sort"
            />
          )}
        </div>
      )}

      {dishes.loading && !dishes.data && <TableSkeleton rows={6} cols={seesPricing ? 5 : 3} />}

      {dishes.error != null && !dishes.data && (
        <ErrorState
          title="No pudimos cargar los platos"
          message={describeError(dishes.error)}
          onRetry={dishes.reload}
        />
      )}

      {dishes.error != null && dishes.data && (
        <RefreshError error={dishes.error} what="la lista de platos" onRetry={dishes.reload} />
      )}

      {dishes.data && rows.length === 0 && !searching && (
        <EmptyState
          icon={<ChefHat />}
          title={canCreate ? "Costea tu primer plato" : "Aún no hay platos"}
          description={
            canCreate
              ? "Ponle nombre y precio, arma su receta con cantidades y verás al instante cuánto te cuesta y cuánto te deja."
              : "Cuando el administrador cree los platos, aquí podrás armar sus recetas y ver su costo."
          }
          actionLabel={canCreate ? "Nuevo plato" : undefined}
          onAction={canCreate ? () => setCreating(true) : undefined}
        />
      )}

      {dishes.data && rows.length === 0 && searching && (
        <div className="list-empty">
          <p>Ningún plato coincide con «{debounced.trim()}».</p>
          <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
            Ver todos
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <div aria-busy={dishes.loading}>
          <Table
            caption={
              seesPricing
                ? "Platos con su costo, precio, ganancia y margen"
                : "Platos con su costo por porción"
            }
            data={rows}
            rowKey={(d) => d.id}
            rowClassName={(d) =>
              d.costStatus === "INCOMPLETO"
                ? "row--warn"
                : hasPricing(d) && d.belowMinMargin
                  ? "row--alert"
                  : undefined
            }
            columns={[
              {
                key: "name",
                header: "Plato",
                render: (d) => <DishTitle dish={d} />,
              },
              {
                key: "cost",
                header: "Te cuesta",
                align: "right",
                render: (d) =>
                  d.cost === null ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <span className="tabular">{formatMoney(d.cost)}</span>
                  ),
              },
              ...(seesPricing
                ? [
                    {
                      key: "price",
                      header: "Lo vendes a",
                      align: "right" as const,
                      render: (d: Dish) =>
                        d.salePrice ? (
                          <span className="tabular">{formatMoney(d.salePrice)}</span>
                        ) : null,
                    },
                    {
                      key: "profit",
                      header: "Te deja",
                      align: "right" as const,
                      render: (d: Dish) =>
                        d.grossProfit && d.margin ? (
                          <span className="cell-stack">
                            <span className="tabular">{formatMoney(d.grossProfit)}</span>
                            <span className="cell-stack__sub tabular">
                              {formatMargin(d.margin)}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        ),
                    },
                    {
                      key: "status",
                      header: "Margen",
                      align: "right" as const,
                      render: (d: Dish) =>
                        hasPricing(d) ? (
                          <MarginStatus
                            margin={d.margin}
                            minMargin={d.minMargin}
                            belowMinMargin={d.belowMinMargin}
                          />
                        ) : null,
                    },
                  ]
                : [
                    {
                      key: "status",
                      header: "Costeo",
                      align: "right" as const,
                      render: (d: Dish) =>
                        d.costStatus === "COMPLETO" ? (
                          <Badge variant="ok">Completo</Badge>
                        ) : (
                          <Badge variant="warn">Incompleto</Badge>
                        ),
                    },
                  ]),
            ]}
          />
        </div>
      )}

      <DishFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(dish) => {
          setCreating(false);
          toast("success", `${dish.name} creado`, "Ahora arma su receta para conocer su costo.");
          navigate(`/dishes/${dish.id}/recipe`);
        }}
      />
    </div>
  );
}

function DishTitle({ dish }: { dish: Dish }) {
  return (
    <div className="cell-title">
      <Link to={`/dishes/${dish.id}`} className="cell-title__link">
        {dish.name}
      </Link>
      <span className="cell-title__sub">
        {dish.category}
        {!dish.active && <Badge variant="neutral">No está a la venta</Badge>}
      </span>
      {dish.costStatus === "INCOMPLETO" && (
        <span className="cell-title__missing">
          {dish.missing.length > 0
            ? `Falta el precio de ${listNames(dish.missing.map((m) => m.name))}`
            : "Sin receta todavía"}
        </span>
      )}
    </div>
  );
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
  return `${names.slice(0, 2).join(", ")} y ${names.length - 2} más`;
}

function summarize(rows: Dish[], seesPricing: boolean, searching: boolean): string {
  if (rows.length === 0) {
    return searching ? "Sin resultados." : "Cuánto te cuesta cada plato y cuánto te deja.";
  }
  const incomplete = rows.filter((d) => d.costStatus === "INCOMPLETO").length;
  const parts = [`${rows.length} ${rows.length === 1 ? "plato" : "platos"}`];
  if (seesPricing) {
    const below = rows.filter((d) => hasPricing(d) && d.belowMinMargin);
    const min = rows.find(hasPricing)?.minMargin;
    if (below.length > 0) {
      parts.push(`${below.length} bajo tu margen mínimo${min ? ` de ${formatWastePct(min)}` : ""}`);
    } else if (min && rows.some((d) => d.margin != null)) {
      parts.push(`ninguno bajo tu margen mínimo de ${formatWastePct(min)}`);
    }
  }
  if (incomplete > 0) parts.push(`${incomplete} con costo incompleto`);
  return parts.join(" · ");
}
