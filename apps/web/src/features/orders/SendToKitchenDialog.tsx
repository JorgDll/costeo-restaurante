import type { KitchenSendDto, OrderDto } from "@costeo/shared";
import { useState } from "react";
import { Button, Dialog } from "../../components";
import { sendToKitchen } from "./api";
import { explainOrderError, OrderErrorNotice, type OrderProblem } from "./OrderErrorNotice";

interface SendToKitchenDialogProps {
  /** Orden cuyas líneas tomadas pasan a cocina; null cierra el diálogo. */
  order: OrderDto | null;
  onClose: () => void;
  onSent: (order: KitchenSendDto) => void;
}

/**
 * Confirmación antes de pasar a cocina (DESIGN.md §1, prevención de errores):
 * a partir de aquí se descuenta el inventario y la línea ya no se puede
 * cancelar, solo marcar como pérdida (BR-21, BR-21a). Si algo no alcanza, no
 * pasa ninguna línea (BR-21b) y se dice qué falta.
 */
export function SendToKitchenDialog({ order, onClose, onSent }: SendToKitchenDialogProps) {
  const [problem, setProblem] = useState<OrderProblem | null>(null);
  const [sending, setSending] = useState(false);
  const pending = order?.lines.filter((l) => l.status === "TOMADA") ?? [];

  const close = () => {
    setProblem(null);
    onClose();
  };

  const send = async () => {
    if (!order) return;
    setSending(true);
    setProblem(null);
    try {
      const sent = await sendToKitchen(order.number);
      setProblem(null);
      onSent(sent);
    } catch (error) {
      setProblem(explainOrderError(error, "pasó nada a cocina"));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      open={order !== null}
      onClose={close}
      title={order ? `¿Pasar a cocina la orden #${order.number}?` : "Pasar a cocina"}
      description="Se descuentan del inventario los ingredientes de estos platos. Después ya no se pueden cancelar: si algo sale mal, se marca como pérdida."
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Volver
          </Button>
          <Button loading={sending} onClick={send} disabled={pending.length === 0} data-autofocus>
            Pasar a cocina
          </Button>
        </>
      }
    >
      {problem && <OrderErrorNotice problem={problem} />}
      <ul className="kitchen-list" aria-label="Platos que pasan a cocina">
        {pending.map((line) => (
          <li key={line.id}>
            <span className="tabular kitchen-list__qty">{line.portions} ×</span> {line.name}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
