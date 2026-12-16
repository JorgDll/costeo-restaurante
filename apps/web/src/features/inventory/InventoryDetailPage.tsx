import {
  type IngredientDto,
  isPositiveDecimalString,
  type MovementDto,
  type StockStatus,
} from "@costeo/shared";
import { MinusCircle, Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import {
  Badge,
  Button,
  ErrorState,
  Notice,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
  useToast,
} from "../../components";
import { describeError, isStatus } from "../../lib/errors";
import { formatQuantity } from "../../lib/format";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { getIngredient, updateIngredient } from "../ingredients/api";
import { listMovements } from "./api";
import { formatMovementDate, MOVEMENT_LABEL, STATUS_LABEL } from "./labels";
import { MovementDialog, type MovementKind } from "./MovementDialog";
import "./inventory.css";

/** Mismo criterio que la API (BR-23): sin existencias, sin stock; igual o bajo el mínimo, bajo. */
function statusOf(ingredient: IngredientDto): StockStatus {
  if (!isPositiveDecimalString(ingredient.stock)) return "SIN_STOCK";
  return ingredient.belowMinStock ? "BAJO" : "OK";
}

/**
 * Detalle de inventario de un ingrediente: cuánto hay, su mínimo y el kardex
 * (cada movimiento con el saldo que dejó, BR-20), más el registro de mermas y
 * ajustes con su motivo.
 */
export function InventoryDetailPage() {
  const { ingredientId = "" } = useParams();
  const ingredient = useResource((signal) => getIngredient(ingredientId, signal), [ingredientId]);

  if (ingredient.loading && !ingredient.data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton width="40%" height="32px" />
        <div className="fact-grid" style={{ marginTop: "var(--space-6)" }}>
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} height="72px" />
          ))}
        </div>
      </div>
    );
  }

  if (!ingredient.data) {
    return (
      <div className="page">
        <PageHeader title="Inventario" back={{ to: "/inventory", label: "Inventario" }} />
        <ErrorState
          title="No pudimos abrir este ingrediente"
          message={describeError(ingredient.error)}
          onRetry={isStatus(ingredient.error, 404) ? undefined : ingredient.reload}
        />
      </div>
    );
  }

  return (
    <InventoryDetail
      ingredient={ingredient.data}
      reload={ingredient.reload}
      reloadError={ingredient.error}
    />
  );
}

function InventoryDetail({
  ingredient,
  reload,
  reloadError,
}: {
  ingredient: IngredientDto;
  reload: () => void;
  /** Error de la última recarga (p. ej. tras guardar): el stock en pantalla puede estar viejo. */
  reloadError: unknown;
}) {
  const { toast } = useToast();
  const canWrite = usePermission("ingredients_inventory", "write");
  const [dialog, setDialog] = useState<MovementKind | null>(null);
  // Se recuerda el último tipo para que el diálogo no cambie de contenido al cerrarse.
  const [lastKind, setLastKind] = useState<MovementKind>("MERMA");
  const [kardexVersion, setKardexVersion] = useState(0);
  const [reactivating, setReactivating] = useState(false);

  const status = statusOf(ingredient);
  const unit = ingredient.baseUnit;

  const open = (kind: MovementKind) => {
    setLastKind(kind);
    setDialog(kind);
  };

  const reactivate = async () => {
    setReactivating(true);
    try {
      await updateIngredient(ingredient.id, { active: true });
      toast("success", `${ingredient.name} reactivado`, "Ya puedes registrar movimientos.");
      setDialog(null);
      reload();
    } catch (error) {
      toast("error", "No se pudo reactivar", describeError(error));
    } finally {
      setReactivating(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/inventory", label: "Inventario" }}
        title={ingredient.name}
        meta={
          <>
            <Badge variant="neutral">{ingredient.category}</Badge>
            {!ingredient.active && <Badge variant="neutral">Desactivado</Badge>}
            <Badge variant={status === "SIN_STOCK" ? "bad" : status === "BAJO" ? "warn" : "ok"}>
              {STATUS_LABEL[status]}
            </Badge>
          </>
        }
        actions={
          canWrite && ingredient.active ? (
            <>
              <Button
                variant="secondary"
                icon={<MinusCircle size={16} />}
                onClick={() => open("MERMA")}
              >
                Registrar merma
              </Button>
              <Button
                variant="secondary"
                icon={<Pencil size={16} />}
                onClick={() => open("AJUSTE_RESTA")}
              >
                Registrar ajuste
              </Button>
            </>
          ) : undefined
        }
      />

      {reloadError != null && <RefreshError error={reloadError} what="el stock" onRetry={reload} />}

      {!ingredient.active && (
        <Notice
          tone="warn"
          title="Este ingrediente está desactivado"
          action={
            canWrite ? (
              <Button size="sm" variant="secondary" onClick={reactivate} loading={reactivating}>
                Reactivar
              </Button>
            ) : undefined
          }
        >
          No admite mermas ni ajustes. Reactívalo para volver a moverlo.
        </Notice>
      )}

      <dl className="fact-grid">
        <div className="fact">
          <dt>Stock</dt>
          <dd className={`tabular stock-figure stock-figure--${status.toLowerCase()}`}>
            {formatQuantity(ingredient.stock, unit)}
          </dd>
          <dd className="fact__note">Suma de todos sus movimientos.</dd>
        </div>
        <div className="fact">
          <dt>Mínimo</dt>
          <dd className="tabular">
            {isPositiveDecimalString(ingredient.minStock) ? (
              formatQuantity(ingredient.minStock, unit)
            ) : (
              <span className="fact__empty">Sin mínimo definido</span>
            )}
          </dd>
          <dd className="fact__note">
            Con este nivel o menos se avisa que se está acabando.{" "}
            <Link to={`/ingredients/${ingredient.id}`}>Cambiar en el ingrediente</Link>
          </dd>
        </div>
      </dl>

      <section className="panel" aria-labelledby="kardex-title">
        <h2 id="kardex-title" className="panel__title">
          Movimientos
        </h2>
        <Kardex key={kardexVersion} ingredientId={ingredient.id} unit={unit} />
      </section>

      <MovementDialog
        open={dialog !== null}
        initialKind={dialog ?? lastKind}
        ingredient={{
          id: ingredient.id,
          name: ingredient.name,
          baseUnit: ingredient.baseUnit,
          stock: ingredient.stock,
        }}
        onClose={() => setDialog(null)}
        onReactivate={reactivate}
        onSaved={(result) => {
          setDialog(null);
          setKardexVersion((v) => v + 1);
          reload();
          const quantity = formatQuantity(result.movement.quantityBase, unit);
          toast(
            "success",
            `${MOVEMENT_LABEL[result.movement.type]} registrada: ${quantity}`,
            `Ahora hay ${formatQuantity(result.item.stock, unit)} de ${ingredient.name}.`,
          );
        }}
      />
    </div>
  );
}

function Kardex({ ingredientId, unit }: { ingredientId: string; unit: IngredientDto["baseUnit"] }) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<MovementDto[]>([]);
  const history = useResource(
    async (signal) => {
      const res = await listMovements(ingredientId, page, signal);
      if (signal.aborted) return res;
      setRows((prev) => {
        if (page === 1) return res.data;
        // Un movimiento nuevo corre la paginación: se descartan los repetidos.
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...res.data.filter((m) => !seen.has(m.id))];
      });
      return res;
    },
    [ingredientId, page],
    { keepPrevious: true },
  );

  if (history.loading && rows.length === 0) return <Skeleton lines={4} />;
  if (history.error != null && rows.length === 0) {
    return (
      <ErrorState
        title="No se pudieron cargar los movimientos"
        message={describeError(history.error)}
        onRetry={history.reload}
      />
    );
  }
  if (rows.length === 0) {
    return (
      <p className="panel__empty">
        Aún no hay movimientos. La primera compra de este ingrediente crea el primero.
      </p>
    );
  }

  const total = history.data?.total ?? rows.length;
  return (
    <>
      {history.error != null && (
        <RefreshError error={history.error} what="los movimientos" onRetry={history.reload} />
      )}
      <Table
        caption="Movimientos del más reciente al más antiguo, con el saldo que dejó cada uno"
        data={rows}
        rowKey={(m) => m.id}
        columns={[
          { key: "date", header: "Fecha", render: (m) => formatMovementDate(m.occurredAt) },
          {
            key: "type",
            header: "Qué pasó",
            render: (m) => (
              <span className="movement-what">
                <span>{MOVEMENT_LABEL[m.type]}</span>
                {m.reason !== MOVEMENT_LABEL[m.type] && (
                  <span className="movement-what__reason">{m.reason}</span>
                )}
              </span>
            ),
          },
          {
            key: "qty",
            header: "Cantidad",
            align: "right",
            render: (m) => (
              <span
                className={`tabular movement-qty movement-qty--${m.quantityBase.startsWith("-") ? "out" : "in"}`}
              >
                {m.quantityBase.startsWith("-") ? "" : "+"}
                {formatQuantity(m.quantityBase, unit)}
              </span>
            ),
          },
          {
            key: "balance",
            header: "Saldo",
            align: "right",
            render: (m) => <span className="tabular">{formatQuantity(m.balanceAfter, unit)}</span>,
          },
        ]}
      />
      {rows.length < total && (
        <Button
          variant="ghost"
          size="sm"
          loading={history.loading}
          onClick={() => setPage((p) => p + 1)}
          className="history-more"
        >
          Ver movimientos anteriores ({total - rows.length})
        </Button>
      )}
    </>
  );
}
