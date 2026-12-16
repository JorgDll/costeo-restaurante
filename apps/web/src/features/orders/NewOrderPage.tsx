import { useNavigate, useParams } from "react-router";
import { ErrorState, PageHeader, Skeleton, useToast } from "../../components";
import { describeError } from "../../lib/errors";
import { useResource } from "../../lib/useResource";
import { getOrder } from "./api";
import { OrderComposer } from "./OrderComposer";
import "./orders.css";

/** Tomar una orden nueva (`/orders/new`). */
export function NewOrderPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  return (
    <div className="page">
      <PageHeader
        title="Nueva orden"
        description="Toca los platos que pidió la mesa. Se pueden cancelar sin costo hasta pasarlos a cocina."
        back={{ to: "/orders", label: "Órdenes" }}
      />
      <OrderComposer
        onCancel={() => navigate("/orders")}
        onSaved={(order) => {
          toast(
            "success",
            `Orden #${order.number} tomada`,
            `${order.tableLabel}: lista para cocina.`,
          );
          navigate(`/orders/${order.number}`);
        }}
      />
    </div>
  );
}

/** Agregar platos a una orden abierta (`/orders/:number/add`). */
export function AddLinesPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const number = Number(useParams().number);
  const order = useResource((signal) => getOrder(number, signal), [number]);

  return (
    <div className="page">
      <PageHeader
        title={
          order.data ? `Agregar a #${number} · ${order.data.tableLabel}` : `Agregar a #${number}`
        }
        back={{ to: `/orders/${number}`, label: `Orden #${number}` }}
      />
      {order.loading && <Skeleton height="240px" />}
      {order.error != null && (
        <ErrorState
          title="No pudimos cargar la orden"
          message={describeError(order.error)}
          onRetry={order.reload}
        />
      )}
      {order.data && (
        <OrderComposer
          order={order.data}
          onCancel={() => navigate(`/orders/${number}`)}
          onSaved={() => {
            toast("success", "Platos agregados", "Quedan tomados, listos para cocina.");
            navigate(`/orders/${number}`);
          }}
        />
      )}
    </div>
  );
}
