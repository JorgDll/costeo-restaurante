import type { AffectedDishDto, IngredientDto, PurchaseDto } from "@costeo/shared";
import { isPositiveDecimalString } from "@costeo/shared";
import { Pencil, Power, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Notice,
  PageHeader,
  RefreshError,
  Skeleton,
  Table,
  useToast,
} from "../../components";
import { describeError, isStatus } from "../../lib/errors";
import {
  formatDate,
  formatMoney,
  formatQuantity,
  formatUnitCost,
  formatWastePct,
  unitLabel,
} from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { deleteIngredient, getIngredient, listPurchases, updateIngredient } from "./api";
import { IngredientFormDialog } from "./IngredientFormDialog";
import { WASTE_ORIGIN_LABEL } from "./labels";
import { PurchaseForm } from "./PurchaseForm";
import "./ingredients.css";

/**
 * Detalle de un ingrediente: costo vigente y efectivo, merma con su origen,
 * stock, registrar compra (O2) e historial de precios (BR-07).
 */
export function IngredientDetailPage() {
  const { id = "" } = useParams();
  const ingredient = useResource((signal) => getIngredient(id, signal), [id]);

  if (ingredient.loading && !ingredient.data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton width="40%" height="32px" />
        <div className="fact-grid fact-grid--loading">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} height="72px" />
          ))}
        </div>
      </div>
    );
  }

  if (!ingredient.data) {
    return (
      <div className="page">
        <PageHeader title="Ingrediente" back={{ to: "/ingredients", label: "Ingredientes" }} />
        <ErrorState
          title="No pudimos abrir este ingrediente"
          message={describeError(ingredient.error)}
          onRetry={isStatus(ingredient.error, 404) ? undefined : ingredient.reload}
        />
      </div>
    );
  }

  return <IngredientDetail ingredient={ingredient.data} onChange={ingredient.setData} />;
}

function IngredientDetail({
  ingredient,
  onChange,
}: {
  ingredient: IngredientDto;
  onChange: (value: IngredientDto) => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [affected, setAffected] = useState<{ title: string; dishes: AffectedDishDto[] } | null>(
    null,
  );
  const [historyVersion, setHistoryVersion] = useState(0);

  const base = unitLabel(ingredient.baseUnit);

  const setActive = async (active: boolean) => {
    setBusy(true);
    try {
      const updated = await updateIngredient(ingredient.id, { active });
      onChange(updated);
      toast(
        "success",
        active ? `${ingredient.name} reactivado` : `${ingredient.name} desactivado`,
        active
          ? "Ya puedes registrarle compras y usarlo en recetas."
          : "No recibirá compras ni entrará en recetas nuevas. Su historial se conserva.",
      );
    } catch (error) {
      toast("error", "No se pudo cambiar el estado", describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        back={{ to: "/ingredients", label: "Ingredientes" }}
        title={ingredient.name}
        meta={
          <>
            <Badge variant="neutral">{ingredient.category}</Badge>
            {!ingredient.active && <Badge variant="neutral">Desactivado</Badge>}
            {ingredient.missingPrice && <Badge variant="warn">Sin precio</Badge>}
            {ingredient.belowMinStock && ingredient.active && (
              <Badge variant="bad">Stock bajo</Badge>
            )}
          </>
        }
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Pencil size={16} />}
              onClick={() => setEditing(true)}
            >
              Editar
            </Button>
            {ingredient.active ? (
              <Button
                variant="ghost"
                icon={<Power size={16} />}
                onClick={() => setActive(false)}
                loading={busy}
              >
                Desactivar
              </Button>
            ) : null}
            <Button variant="ghost" icon={<Trash2 size={16} />} onClick={() => setDeleting(true)}>
              Borrar
            </Button>
          </>
        }
      />

      {!ingredient.active && (
        <Notice
          tone="warn"
          title="Este ingrediente está desactivado"
          action={
            <Button size="sm" variant="secondary" onClick={() => setActive(true)} loading={busy}>
              Reactivar
            </Button>
          }
        >
          No recibe compras ni entra en recetas nuevas. Reactívalo para volver a usarlo.
        </Notice>
      )}

      <dl className="fact-grid">
        <div className="fact">
          <dt>Costo vigente</dt>
          <dd>
            {ingredient.currentUnitCost === null ? (
              <span className="fact__empty">Sin precio: registra una compra</span>
            ) : (
              <span className="tabular">
                {formatUnitCost(ingredient.currentUnitCost)}
                <span className="unit-suffix"> por {base}</span>
              </span>
            )}
          </dd>
          <dd className="fact__note">De la última compra registrada.</dd>
        </div>
        <div className="fact">
          <dt>Costo real, con merma</dt>
          <dd>
            {ingredient.effectiveUnitCost === null ? (
              <span className="fact__empty">—</span>
            ) : (
              <span className="tabular">
                {formatUnitCost(ingredient.effectiveUnitCost)}
                <span className="unit-suffix"> por {base} limpio</span>
              </span>
            )}
          </dd>
          <dd className="fact__note">Es el que usan las recetas.</dd>
        </div>
        <div className="fact">
          <dt>Merma</dt>
          <dd>
            {ingredient.wasteOrigin === "SIN_DEFINIR" ? (
              <span className="fact__empty">Sin definir (cuenta como 0 %)</span>
            ) : (
              <span className="tabular">{formatWastePct(ingredient.wastePct)}</span>
            )}
          </dd>
          <dd className="fact__note">{WASTE_ORIGIN_LABEL[ingredient.wasteOrigin]}</dd>
        </div>
        <div className="fact">
          <dt>Stock</dt>
          <dd className="tabular">{formatQuantity(ingredient.stock, ingredient.baseUnit)}</dd>
          <dd className="fact__note">
            {isPositiveDecimalString(ingredient.minStock)
              ? `Mínimo ${formatQuantity(ingredient.minStock, ingredient.baseUnit)}`
              : "Sin mínimo definido"}
          </dd>
        </div>
      </dl>

      {affected && (
        <Notice
          tone="info"
          role="status"
          title={affected.title}
          action={
            <Button size="sm" variant="ghost" onClick={() => setAffected(null)}>
              Entendido
            </Button>
          }
        >
          {affected.dishes.length === 0 ? (
            "Ningún plato activo lo usa todavía."
          ) : (
            <ul className="affected-list">
              {affected.dishes.map((dish) => (
                <li key={dish.id}>
                  <Link to={`/dishes/${dish.id}`}>{dish.name}</Link>
                  <span className="tabular">
                    {dish.cost === null
                      ? "costo incompleto"
                      : `ahora cuesta ${formatMoney(dish.cost)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      <div className="detail-columns">
        <section className="panel" aria-labelledby="purchase-title">
          <h2 id="purchase-title" className="panel__title">
            Registrar compra
          </h2>
          {ingredient.active ? (
            <PurchaseForm
              ingredient={ingredient}
              onReactivate={() => setActive(true)}
              onSaved={(result) => {
                onChange(result.ingredient);
                setHistoryVersion((v) => v + 1);
                const n = result.affectedDishes.length;
                const title = `Precio actualizado: ${formatUnitCost(result.purchase.unitCostBase)} por ${base}`;
                const detail =
                  n === 0
                    ? "Ningún plato activo lo usa todavía."
                    : `${n} ${n === 1 ? "plato recalculado" : "platos recalculados"}.`;
                toast("success", title, detail);
                setAffected({
                  title:
                    n === 0
                      ? title
                      : `${n} ${n === 1 ? "plato cambió" : "platos cambiaron"} de costo con esta compra`,
                  dishes: result.affectedDishes,
                });
              }}
            />
          ) : (
            <p className="panel__empty">Reactiva el ingrediente para registrar compras.</p>
          )}
        </section>

        <section className="panel" aria-labelledby="history-title">
          <h2 id="history-title" className="panel__title">
            Historial de precios
          </h2>
          <PurchaseHistory key={historyVersion} ingredientId={ingredient.id} baseUnit={base} />
        </section>
      </div>

      <IngredientFormDialog
        open={editing}
        ingredient={ingredient}
        onClose={() => setEditing(false)}
        onSaved={(result) => {
          setEditing(false);
          const { affectedDishes, ...updated } = result;
          onChange(updated);
          toast("success", "Cambios guardados");
          if (affectedDishes && affectedDishes.length > 0) {
            setAffected({
              title: `La merma cambió el costo de ${affectedDishes.length} ${affectedDishes.length === 1 ? "plato" : "platos"}`,
              dishes: affectedDishes,
            });
          }
        }}
      />

      <DeleteIngredientDialog
        open={deleting}
        ingredient={ingredient}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          toast("success", `${ingredient.name} borrado`);
          navigate("/ingredients");
        }}
        onDeactivate={async () => {
          setDeleting(false);
          await setActive(false);
        }}
      />
    </div>
  );
}

function PurchaseHistory({ ingredientId, baseUnit }: { ingredientId: string; baseUnit: string }) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PurchaseDto[]>([]);
  const history = useResource(
    async (signal) => {
      const res = await listPurchases(ingredientId, page, signal);
      if (signal.aborted) return res;
      setRows((prev) => (page === 1 ? res.data : [...prev, ...res.data]));
      return res;
    },
    [ingredientId, page],
    { keepPrevious: true },
  );

  if (history.loading && rows.length === 0) return <Skeleton lines={4} />;
  if (history.error != null && rows.length === 0) {
    return (
      <ErrorState
        title="No se pudo cargar el historial"
        message={describeError(history.error)}
        onRetry={history.reload}
      />
    );
  }
  if (rows.length === 0) {
    return (
      <p className="panel__empty">
        Aún no hay compras. La primera que registres fija su costo por {baseUnit}.
      </p>
    );
  }

  const total = history.data?.total ?? rows.length;
  return (
    <>
      {history.error != null && (
        <RefreshError error={history.error} what="el historial" onRetry={history.reload} />
      )}
      <Table
        caption="Compras registradas, de la más reciente a la más antigua"
        data={rows}
        rowKey={(p) => p.id}
        columns={[
          { key: "date", header: "Fecha", render: (p) => formatDate(p.purchasedAt) },
          {
            key: "qty",
            header: "Compra",
            align: "right",
            render: (p) => (
              <span className="cell-stack">
                <span className="tabular">{formatMoney(p.totalPrice)}</span>
                <span className="cell-stack__sub tabular">
                  {formatQuantity(p.quantity, p.unit)}
                </span>
              </span>
            ),
          },
          {
            key: "unit",
            header: `Por ${baseUnit}`,
            align: "right",
            render: (p) => <span className="tabular">{formatUnitCost(p.unitCostBase)}</span>,
          },
          {
            key: "supplier",
            header: "Proveedor",
            render: (p) => p.supplier ?? <span className="text-muted">—</span>,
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
          Ver compras anteriores ({total - rows.length})
        </Button>
      )}
    </>
  );
}

function DeleteIngredientDialog({
  open,
  ingredient,
  onClose,
  onDeleted,
  onDeactivate,
}: {
  open: boolean;
  ingredient: IngredientDto;
  onClose: () => void;
  onDeleted: () => void;
  onDeactivate: () => void;
}) {
  const [state, setState] = useState<"confirm" | "inUse" | "error">("confirm");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  const close = () => {
    setState("confirm");
    onClose();
  };

  const confirm = async () => {
    setWorking(true);
    try {
      await deleteIngredient(ingredient.id);
      setState("confirm");
      onDeleted();
    } catch (error) {
      if (isStatus(error, 409)) setState("inUse");
      else {
        setMessage(describeError(error));
        setState("error");
      }
    } finally {
      setWorking(false);
    }
  };

  if (state === "inUse") {
    return (
      <Dialog
        // Otra clave: el diálogo se vuelve a abrir y el foco va a "Desactivarlo".
        key="inUse"
        open={open}
        onClose={close}
        title={`No se puede borrar ${ingredient.name}`}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Dejarlo como está
            </Button>
            {ingredient.active && (
              <Button onClick={onDeactivate} data-autofocus>
                Desactivarlo
              </Button>
            )}
          </>
        }
      >
        <p>
          Ya tiene historia: aparece en alguna receta, tiene compras o movimientos de inventario.
          Borrarlo dejaría esos registros sin sentido.
        </p>
        <p className="text-secondary">
          {ingredient.active
            ? "Puedes desactivarlo: deja de recibir compras y no se ofrece en recetas nuevas, pero su historial se conserva."
            : "Ya está desactivado, así que no aparece en compras ni en recetas nuevas."}
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      key="confirm"
      open={open}
      onClose={close}
      title={`¿Borrar ${ingredient.name}?`}
      description="Solo se borra si nunca se usó. Si ya tiene compras o está en una receta, te ofreceremos desactivarlo."
      footer={
        <>
          <Button variant="secondary" onClick={close} data-autofocus>
            Cancelar
          </Button>
          <Button variant="danger" onClick={confirm} loading={working}>
            Borrar
          </Button>
        </>
      }
    >
      {state === "error" && (
        <Notice tone="bad" role="alert" title="No se pudo borrar">
          {message}
        </Notice>
      )}
    </Dialog>
  );
}
