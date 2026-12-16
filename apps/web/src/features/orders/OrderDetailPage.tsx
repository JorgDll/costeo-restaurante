import type { OrderDto, OrderLineDto } from "@costeo/shared";
import Decimal from "decimal.js";
import { ChefHat, Plus, Receipt } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Button,
  ErrorState,
  Notice,
  PageHeader,
  Skeleton,
  TableSkeleton,
  useToast,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { usePermission } from "../../lib/usePermission";
import { useResource } from "../../lib/useResource";
import { cancelLine, getOrder, issueInvoice } from "./api";
import { LossDialog } from "./LossDialog";
import {
  describeTriggeredAlerts,
  formatDateTime,
  inKitchen,
  pendingKitchen,
  summarizeLines,
} from "./labels";
import { explainOrderError, OrderErrorNotice, type OrderProblem } from "./OrderErrorNotice";
import { OrderLines } from "./OrderLines";
import { OrderStatusBadge } from "./OrdersPage";
import { SendToKitchenDialog } from "./SendToKitchenDialog";
import "./orders.css";

/**
 * Detalle de una orden: sus líneas con el estado de cada una y la siguiente
 * acción según quién mira (BR-42). ADMIN toma, cancela y factura; cocina
 * (ADMIN e INVENTARIO) pasa a cocina y marca pérdidas.
 */
export function OrderDetailPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const number = Number(useParams().number);
  const order = useResource((signal) => getOrder(number, signal), [number]);
  const canTake = usePermission("orders", "write");
  const canCook = usePermission("kitchen", "write");
  const canInvoice = usePermission("invoicing", "write");
  const showPrice = usePermission("sale_pricing", "read");

  const [sending, setSending] = useState<OrderDto | null>(null);
  const [losing, setLosing] = useState<OrderLineDto | null>(null);
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [invoicing, setInvoicing] = useState(false);
  const [problem, setProblem] = useState<OrderProblem | null>(null);

  const data = order.data;

  const cancel = async (line: OrderLineDto) => {
    setBusyLine(line.id);
    setProblem(null);
    try {
      order.setData(await cancelLine(number, line.id));
      toast("success", `${line.name} cancelado`, "No se descontó nada del inventario.");
    } catch (error) {
      setProblem(explainOrderError(error, "canceló la línea"));
      order.reload();
    } finally {
      setBusyLine(null);
    }
  };

  const invoice = async () => {
    setInvoicing(true);
    setProblem(null);
    try {
      const issued = await issueInvoice(number);
      toast("success", `Factura #${issued.number} emitida`, `Total ${formatMoney(issued.total)}.`);
      navigate(`/invoices/${issued.number}`);
    } catch (error) {
      setProblem(explainOrderError(error, "emitió la factura"));
      order.reload();
    } finally {
      setInvoicing(false);
    }
  };

  if (order.loading && !data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton height="56px" />
        <TableSkeleton rows={3} cols={4} />
      </div>
    );
  }
  if (order.error != null && !data) {
    return (
      <div className="page">
        <PageHeader title={`Orden #${number}`} back={{ to: "/orders", label: "Órdenes" }} />
        <ErrorState
          title="No pudimos cargar la orden"
          message={describeError(order.error)}
          onRetry={order.reload}
        />
      </div>
    );
  }
  if (!data) return null;

  const open = data.status === "ABIERTA";
  const pending = pendingKitchen(data);
  const cooking = inKitchen(data);
  const billable = billableSubtotal(data);

  return (
    <div className="page">
      <PageHeader
        title={`Orden #${data.number} · ${data.tableLabel}`}
        // Sin punto final: la hora ya termina en "a. m." o "p. m.".
        description={`${summarizeLines(data)} · abierta el ${formatDateTime(data.openedAt)}`}
        back={canTake ? { to: "/orders", label: "Órdenes" } : { to: "/kitchen", label: "Cocina" }}
        meta={<OrderStatusBadge order={data} />}
        actions={
          <>
            {open && canTake && (
              <Button
                variant="secondary"
                icon={<Plus size={16} />}
                onClick={() => navigate(`/orders/${number}/add`)}
              >
                Agregar platos
              </Button>
            )}
            {pending > 0 && canCook && (
              <Button icon={<ChefHat size={16} />} onClick={() => setSending(data)}>
                Pasar a cocina ({pending})
              </Button>
            )}
            {open && pending === 0 && cooking > 0 && canInvoice && (
              <Button icon={<Receipt size={16} />} loading={invoicing} onClick={invoice}>
                Facturar
              </Button>
            )}
          </>
        }
      />

      {problem && <OrderErrorNotice problem={problem} />}

      {open && pending > 0 && cooking > 0 && canInvoice && (
        <Notice tone="info" title="Para facturar, primero decide qué pasa con lo tomado">
          Pasa a cocina o cancela los platos tomados: una orden se factura una sola vez.
        </Notice>
      )}

      <OrderLines
        caption={`Platos de la orden #${data.number}`}
        lines={data.lines}
        showPrice={showPrice}
        busyLineId={busyLine}
        {...(open && canTake ? { onCancel: cancel } : {})}
        {...(canCook ? { onLoss: setLosing } : {})}
      />

      {showPrice && cooking > 0 && (
        <dl className="ticket__total ticket__total--page">
          <dt>Por cobrar (en cocina, sin impuesto)</dt>
          <dd className="tabular">{formatMoney(billable)}</dd>
        </dl>
      )}

      {data.invoiceNumber !== null && canInvoice && (
        <p>
          <Link to={`/invoices/${data.invoiceNumber}`}>Ver la factura #{data.invoiceNumber}</Link>
        </p>
      )}

      <SendToKitchenDialog
        order={sending}
        onClose={() => setSending(null)}
        onSent={(sent) => {
          setSending(null);
          order.setData(sent);
          const n = sent.lines.filter((l) => l.status === "EN_COCINA").length;
          toast(
            "success",
            "En cocina",
            `${n} ${n === 1 ? "plato" : "platos"} en preparación; el inventario ya se descontó.`,
          );
          const low = describeTriggeredAlerts(sent.alertsTriggered);
          if (low) toast("warning", "Stock bajo", low);
        }}
      />
      <LossDialog
        orderNumber={number}
        line={losing}
        onClose={() => setLosing(null)}
        onSaved={(updated) => {
          toast("success", `${losing?.name ?? "Plato"} marcado como pérdida`);
          setLosing(null);
          order.setData(updated);
        }}
      />
    </div>
  );
}

/** Subtotal de lo que hoy se facturaría: las líneas en cocina a su precio congelado (BR-34, BR-35). */
function billableSubtotal(order: OrderDto): string {
  return order.lines
    .filter((l) => l.status === "EN_COCINA" && l.unitPrice)
    .reduce(
      (sum, l) => sum.plus(new Decimal(l.unitPrice as string).times(l.portions)),
      new Decimal(0),
    )
    .toFixed(2);
}
