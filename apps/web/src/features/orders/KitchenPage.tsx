import type { OrderDto, OrderLineDto } from "@costeo/shared";
import { ChefHat, RefreshCw, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  RefreshError,
  Skeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { listOpenOrders } from "./api";
import { LossDialog } from "./LossDialog";
import { describeTriggeredAlerts, formatTime, inKitchen, pendingKitchen } from "./labels";
import { LineStatusBadge } from "./OrderLines";
import { SendToKitchenDialog } from "./SendToKitchenDialog";
import "./orders.css";

interface LossTarget {
  orderNumber: number;
  line: OrderLineDto;
}

/**
 * Vista de cocina (S4): las órdenes abiertas con platos por preparar o en
 * preparación, de la más antigua a la más reciente (primero lo que lleva más
 * tiempo esperando). "Pasar a cocina" descuenta el inventario (BR-21);
 * después, si algo sale mal, se marca pérdida con su motivo (BR-21a).
 */
export function KitchenPage() {
  const { toast } = useToast();
  const canCook = usePermission("kitchen", "write");
  const orders = useResource((signal) => listOpenOrders(signal), [], {
    keepPrevious: true,
  });
  const [sending, setSending] = useState<OrderDto | null>(null);
  const [losing, setLosing] = useState<LossTarget | null>(null);

  const active = (orders.data ?? [])
    .filter((o) => pendingKitchen(o) + inKitchen(o) > 0)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  const pendingTotal = active.reduce((n, o) => n + pendingKitchen(o), 0);
  const cookingTotal = active.reduce((n, o) => n + inKitchen(o), 0);

  const replace = (updated: OrderDto) => {
    if (!orders.data) return;
    orders.setData(orders.data.map((o) => (o.number === updated.number ? updated : o)));
  };

  return (
    <div className="page">
      <PageHeader
        title="Cocina"
        description={
          orders.data
            ? `${pendingTotal} por pasar a cocina · ${cookingTotal} en preparación.`
            : "Lo que hay que preparar, por orden de llegada."
        }
        actions={
          <Button
            variant="secondary"
            icon={<RefreshCw size={16} />}
            loading={orders.loading && orders.data !== undefined}
            onClick={orders.reload}
          >
            Actualizar
          </Button>
        }
      />

      {orders.loading && !orders.data && (
        <div className="kitchen-board" aria-busy="true">
          <Skeleton height="180px" />
          <Skeleton height="180px" />
        </div>
      )}
      {orders.error != null && !orders.data && (
        <ErrorState
          title="No pudimos cargar las órdenes"
          message={describeError(orders.error)}
          onRetry={orders.reload}
        />
      )}
      {orders.error != null && orders.data && (
        <RefreshError error={orders.error} what="las órdenes" onRetry={orders.reload} />
      )}

      {orders.data && active.length === 0 && (
        <EmptyState
          icon={<UtensilsCrossed />}
          title="Nada pendiente en cocina"
          description="Cuando se tome una orden, sus platos aparecen aquí para pasarlos a cocina."
        />
      )}

      {active.length > 0 && (
        <ul className="kitchen-board" aria-label="Órdenes en cocina">
          {active.map((order) => {
            const pending = pendingKitchen(order);
            const lines = order.lines.filter(
              (l) => l.status === "TOMADA" || l.status === "EN_COCINA",
            );
            return (
              <li key={order.number} className="kitchen-ticket">
                <header className="kitchen-ticket__head">
                  <h2 className="kitchen-ticket__title">
                    <Link to={`/orders/${order.number}`}>
                      #{order.number} · {order.tableLabel}
                    </Link>
                  </h2>
                  <span className="kitchen-ticket__time">
                    Desde las {formatTime(order.openedAt)}
                  </span>
                </header>
                <ul className="kitchen-ticket__lines">
                  {lines.map((line) => (
                    <li key={line.id} className="kitchen-ticket__line">
                      <span className="kitchen-list__qty tabular">{line.portions} ×</span>
                      <span className="kitchen-ticket__dish">{line.name}</span>
                      <LineStatusBadge status={line.status} />
                      {line.status === "EN_COCINA" && canCook && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Marcar pérdida de ${line.name} (orden #${order.number})`}
                          onClick={() => setLosing({ orderNumber: order.number, line })}
                        >
                          Pérdida
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {pending > 0 && canCook && (
                  <Button
                    icon={<ChefHat size={16} />}
                    aria-label={`Pasar a cocina la orden #${order.number}`}
                    onClick={() => setSending(order)}
                  >
                    Pasar a cocina ({pending})
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <SendToKitchenDialog
        order={sending}
        onClose={() => setSending(null)}
        onSent={(sent) => {
          setSending(null);
          replace(sent);
          toast("success", `Orden #${sent.number} en cocina`, "El inventario ya se descontó.");
          const low = describeTriggeredAlerts(sent.alertsTriggered);
          if (low) toast("warning", "Stock bajo", low);
        }}
      />
      <LossDialog
        orderNumber={losing?.orderNumber ?? 0}
        line={losing?.line ?? null}
        onClose={() => setLosing(null)}
        onSaved={(updated) => {
          toast("success", `${losing?.line.name ?? "Plato"} marcado como pérdida`);
          setLosing(null);
          replace(updated);
        }}
      />
    </div>
  );
}
