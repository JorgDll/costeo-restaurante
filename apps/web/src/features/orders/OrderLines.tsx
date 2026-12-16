import type { OrderLineDto } from "@costeo/shared";
import Decimal from "decimal.js";
import { Badge, Button, Table } from "../../components";
import { formatMoney } from "../../lib/format";
import { formatTime, LINE_STATUS_LABEL, LINE_STATUS_TONE, LOSS_REASON_LABEL } from "./labels";

export function LineStatusBadge({ status }: { status: OrderLineDto["status"] }) {
  return <Badge variant={LINE_STATUS_TONE[status]}>{LINE_STATUS_LABEL[status]}</Badge>;
}

interface OrderLinesProps {
  lines: OrderLineDto[];
  caption: string;
  /** Mostrar el precio de venta (solo quien tiene `sale_pricing`, BR-42). */
  showPrice: boolean;
  /** Cancelar una línea tomada (módulo `orders`). */
  onCancel?: (line: OrderLineDto) => void;
  /** Marcar pérdida en una línea en cocina (módulo `kitchen`). */
  onLoss?: (line: OrderLineDto) => void;
  /** Línea con una acción en curso. */
  busyLineId?: string | null;
}

/**
 * Las líneas de una orden con su estado en texto y color (BR-21a). Las
 * acciones dependen del estado: una línea tomada se puede cancelar sin costo;
 * una en cocina ya consumió inventario y solo puede marcarse como pérdida.
 */
export function OrderLines({
  lines,
  caption,
  showPrice,
  onCancel,
  onLoss,
  busyLineId,
}: OrderLinesProps) {
  const hasActions = onCancel !== undefined || onLoss !== undefined;
  return (
    <Table
      caption={caption}
      data={lines}
      rowKey={(l) => l.id}
      rowClassName={(l) =>
        l.status === "CANCELADA" || l.status === "PERDIDA" ? "row--inactive" : undefined
      }
      columns={[
        {
          key: "dish",
          header: "Plato",
          render: (l) => (
            <div className="cell-title">
              <span className="cell-title__link">{l.name}</span>
              <span className="cell-title__sub">{lineDetail(l)}</span>
            </div>
          ),
        },
        {
          key: "portions",
          header: "Porciones",
          align: "right",
          render: (l) => <span className="tabular">{l.portions}</span>,
        },
        {
          key: "status",
          header: "Estado",
          render: (l) => <LineStatusBadge status={l.status} />,
        },
        ...(showPrice
          ? [
              {
                key: "amount",
                header: "Importe",
                align: "right" as const,
                render: (l: OrderLineDto) => <LineAmount line={l} />,
              },
            ]
          : [
              {
                key: "cost",
                header: "Costo",
                align: "right" as const,
                render: (l: OrderLineDto) =>
                  l.unitCost === null ? (
                    <span className="cell-stack__sub">Se fija al pasar a cocina</span>
                  ) : (
                    <span className="tabular">
                      {formatMoney(new Decimal(l.unitCost).times(l.portions).toFixed(2))}
                    </span>
                  ),
              },
            ]),
        ...(hasActions
          ? [
              {
                key: "actions",
                header: "Acciones",
                align: "right" as const,
                render: (l: OrderLineDto) => (
                  <span className="row-actions">
                    {l.status === "TOMADA" && onCancel && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyLineId === l.id}
                        aria-label={`Cancelar ${l.name}`}
                        onClick={() => onCancel(l)}
                      >
                        Cancelar
                      </Button>
                    )}
                    {l.status === "EN_COCINA" && onLoss && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Marcar pérdida de ${l.name}`}
                        onClick={() => onLoss(l)}
                      >
                        Marcar pérdida
                      </Button>
                    )}
                  </span>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

function lineDetail(line: OrderLineDto): string {
  if (line.status === "PERDIDA" && line.lossReason) {
    const reason = LOSS_REASON_LABEL[line.lossReason];
    return line.lossNote ? `${reason}: ${line.lossNote}` : reason;
  }
  if (line.sentToKitchenAt) return `A cocina a las ${formatTime(line.sentToKitchenAt)}`;
  if (line.status === "TOMADA") return "Aún no descuenta inventario";
  return "";
}

/** Importe con el precio congelado al pasar a cocina (BR-35); antes no hay precio fijado. */
function LineAmount({ line }: { line: OrderLineDto }) {
  const price = line.unitPrice ?? null;
  if (price === null) return <span className="cell-stack__sub">Se fija al pasar a cocina</span>;
  const amount = formatMoney(new Decimal(price).times(line.portions).toFixed(2));
  const struck = line.status === "CANCELADA" || line.status === "PERDIDA";
  return (
    <span className="cell-stack">
      <span className={`tabular${struck ? " amount--void" : ""}`}>{amount}</span>
      <span className="cell-stack__sub">
        {line.portions} × {formatMoney(price)}
      </span>
    </span>
  );
}
