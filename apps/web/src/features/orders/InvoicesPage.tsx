import type { InvoiceStatus, InvoiceSummaryDto } from "@costeo/shared";
import Decimal from "decimal.js";
import { Receipt } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import {
  Badge,
  EmptyState,
  ErrorState,
  PageHeader,
  RefreshError,
  Table,
  TableSkeleton,
} from "../../components";
import { describeError } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { listInvoices } from "./api";
import { formatDateTime } from "./labels";
import "./orders.css";

const FILTERS: { value: InvoiceStatus | undefined; label: string }[] = [
  { value: undefined, label: "Todas" },
  { value: "EMITIDA", label: "Emitidas" },
  { value: "ANULADA", label: "Anuladas" },
];

/** Facturas simuladas (S4, solo ADMIN): la más reciente primero. */
export function InvoicesPage() {
  const [status, setStatus] = useState<InvoiceStatus | undefined>(undefined);
  const invoices = useResource((signal) => listInvoices(status, signal), [status], {
    keepPrevious: true,
  });
  const data = invoices.data;

  return (
    <div className="page">
      <PageHeader
        title="Facturas"
        description={data ? describeList(data) : "Lo que se cobró, con su impuesto."}
      />

      <fieldset className="filter-chips">
        <legend className="sr-only">Estado de la factura</legend>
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

      {invoices.loading && !data && <TableSkeleton rows={4} cols={4} />}
      {invoices.error != null && !data && (
        <ErrorState
          title="No pudimos cargar las facturas"
          message={describeError(invoices.error)}
          onRetry={invoices.reload}
        />
      )}
      {invoices.error != null && data && (
        <RefreshError error={invoices.error} what="las facturas" onRetry={invoices.reload} />
      )}

      {data && data.length === 0 && (
        <EmptyState
          icon={<Receipt />}
          title="Todavía no hay facturas"
          description="Se emiten desde una orden cuando sus platos ya pasaron a cocina."
        />
      )}

      {data && data.length > 0 && (
        <Table
          caption="Facturas"
          data={data}
          rowKey={(i) => String(i.number)}
          rowClassName={(i) => (i.status === "ANULADA" ? "row--inactive" : undefined)}
          columns={[
            {
              key: "number",
              header: "Factura",
              render: (i) => (
                <div className="cell-title">
                  <Link className="cell-title__link" to={`/invoices/${i.number}`}>
                    #{i.number}
                  </Link>
                  <span className="cell-title__sub">
                    Orden #{i.orderNumber} · {i.tableLabel}
                  </span>
                </div>
              ),
            },
            {
              key: "issued",
              header: "Emitida",
              render: (i) => <span className="tabular">{formatDateTime(i.issuedAt)}</span>,
            },
            {
              key: "status",
              header: "Estado",
              render: (i) =>
                i.status === "ANULADA" ? (
                  <Badge variant="bad">Anulada</Badge>
                ) : (
                  <Badge variant="ok">Emitida</Badge>
                ),
            },
            {
              key: "total",
              header: "Total",
              align: "right",
              render: (i) => (
                <span className={`tabular${i.status === "ANULADA" ? " amount--void" : ""}`}>
                  {formatMoney(i.total)}
                </span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

function describeList(invoices: InvoiceSummaryDto[]): string {
  const issued = invoices.filter((i) => i.status === "EMITIDA");
  if (invoices.length === 0) return "Sin facturas.";
  const total = issued.reduce((sum, i) => sum.plus(i.total), new Decimal(0)).toFixed(2);
  const voided = invoices.length - issued.length;
  const base = `${issued.length} ${issued.length === 1 ? "emitida" : "emitidas"} por ${formatMoney(total)}`;
  return voided > 0
    ? `${base} · ${voided} ${voided === 1 ? "anulada (no cuenta" : "anuladas (no cuentan"} como venta).`
    : `${base}.`;
}
