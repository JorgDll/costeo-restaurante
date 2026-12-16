import type { OrderDto, OrderStatus } from "@costeo/shared";
import { Plus, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  RefreshError,
  Table,
  TableSkeleton,
} from "../../components";
import { describeError } from "../../lib/errors";
import { usePermission } from "../../lib/usePermission";
import { listOrders } from "./api";
import { LoadMore } from "./LoadMore";
import { formatDateTime, formatTime, summarizeLines } from "./labels";
import { usePagedList } from "./usePagedList";
import "./orders.css";

const FILTERS: { value: OrderStatus | undefined; label: string }[] = [
  { value: "ABIERTA", label: "Abiertas" },
  { value: "CERRADA", label: "Cerradas" },
  { value: undefined, label: "Todas" },
];

/**
 * Órdenes (S4): abre en las abiertas, que son las que piden algo (pasar a
 * cocina, facturar). Cada fila resume en una frase lo que falta.
 */
export function OrdersPage() {
  const navigate = useNavigate();
  const canTake = usePermission("orders", "write");
  const [status, setStatus] = useState<OrderStatus | undefined>("ABIERTA");
  const orders = usePagedList((page, signal) => listOrders(status, page, signal), [status]);
  const data = orders.items;

  return (
    <div className="page">
      <PageHeader
        title="Órdenes"
        description={data ? describeList(orders.total, status) : "Lo que se pidió en cada mesa."}
        actions={
          canTake && (
            <Button icon={<Plus size={16} />} onClick={() => navigate("/orders/new")}>
              Nueva orden
            </Button>
          )
        }
      />

      <fieldset className="filter-chips">
        <legend className="sr-only">Estado de la orden</legend>
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            className="filter-chip"
            aria-pressed={status === f.value}
            onClick={() => setStatus(f.value)}
          >
            {f.label}
          </button>
        ))}
      </fieldset>

      {orders.loading && !data && <TableSkeleton rows={4} cols={4} />}
      {orders.error != null && !data && (
        <ErrorState
          title="No pudimos cargar las órdenes"
          message={describeError(orders.error)}
          onRetry={orders.reload}
        />
      )}
      {orders.error != null && data && (
        <RefreshError error={orders.error} what="las órdenes" onRetry={orders.reload} />
      )}

      {data && data.length === 0 && (
        <EmptyState
          icon={<ShoppingCart />}
          title={status === "ABIERTA" ? "No hay órdenes abiertas" : "Todavía no hay órdenes"}
          description="Cuando una mesa pida, toma la orden aquí: los platos quedan tomados hasta pasar a cocina."
          {...(canTake
            ? { actionLabel: "Nueva orden", onAction: () => navigate("/orders/new") }
            : {})}
        />
      )}

      {data && data.length > 0 && (
        <Table
          caption="Órdenes"
          data={data}
          rowKey={(o) => String(o.number)}
          rowClassName={(o) => (o.status === "CERRADA" ? "row--inactive" : undefined)}
          columns={[
            {
              key: "order",
              header: "Orden",
              render: (o) => (
                <div className="cell-title">
                  <Link className="cell-title__link" to={`/orders/${o.number}`}>
                    #{o.number} · {o.tableLabel}
                  </Link>
                  <span className="cell-title__sub">{summarizeLines(o)}</span>
                </div>
              ),
            },
            {
              key: "opened",
              header: "Abierta",
              render: (o) => <span className="tabular">{formatDateTime(o.openedAt)}</span>,
            },
            {
              key: "status",
              header: "Estado",
              render: (o) => <OrderStatusBadge order={o} />,
            },
            {
              key: "invoice",
              header: "Factura",
              align: "right",
              render: (o) =>
                o.invoiceNumber !== null ? (
                  <Link to={`/invoices/${o.invoiceNumber}`} className="tabular">
                    #{o.invoiceNumber}
                  </Link>
                ) : (
                  <span className="cell-stack__sub">—</span>
                ),
            },
          ]}
        />
      )}
      <LoadMore list={orders} what="órdenes" />
    </div>
  );
}

export function OrderStatusBadge({ order }: { order: OrderDto }) {
  if (order.status === "CERRADA") {
    return (
      <Badge variant="neutral">
        Cerrada{order.closedAt ? ` a las ${formatTime(order.closedAt)}` : ""}
      </Badge>
    );
  }
  return <Badge variant="info">Abierta</Badge>;
}

/** Con el total del servidor, no con lo cargado: la lista llega por páginas. */
function describeList(n: number, status: OrderStatus | undefined): string {
  if (status === "ABIERTA") {
    return n === 1 ? "1 orden abierta." : `${n} órdenes abiertas.`;
  }
  if (status === "CERRADA") return n === 1 ? "1 orden cerrada." : `${n} órdenes cerradas.`;
  return n === 1 ? "1 orden." : `${n} órdenes.`;
}
