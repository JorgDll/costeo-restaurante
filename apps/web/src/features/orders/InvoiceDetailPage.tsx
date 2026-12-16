import type { InvoiceDto } from "@costeo/shared";
import { Ban, Printer } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router";
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  Notice,
  PageHeader,
  Skeleton,
  useToast,
} from "../../components";
import { describeError, splitFieldErrors } from "../../lib/errors";
import { formatMoney } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { getInvoice, voidInvoice } from "./api";
import "../hr/hr.css";
import { formatDateTime } from "./labels";
import "./orders.css";

/**
 * Factura simulada (BR-34, BR-37): se lee como una cuenta, con el impuesto
 * desglosado y la leyenda "sin valor fiscal". Anular no la borra ni devuelve
 * inventario: sus platos pasan a pérdida y deja de contar como venta.
 */
export function InvoiceDetailPage() {
  const { toast } = useToast();
  const number = Number(useParams().number);
  const invoice = useResource((signal) => getInvoice(number, signal), [number]);
  const [voiding, setVoiding] = useState(false);
  const data = invoice.data;

  if (invoice.loading && !data) {
    return (
      <div className="page" aria-busy="true">
        <Skeleton height="56px" />
        <Skeleton height="320px" />
      </div>
    );
  }
  if (invoice.error != null && !data) {
    return (
      <div className="page">
        <PageHeader title={`Factura #${number}`} back={{ to: "/invoices", label: "Facturas" }} />
        <ErrorState
          title="No pudimos cargar la factura"
          message={describeError(invoice.error)}
          onRetry={invoice.reload}
        />
      </div>
    );
  }
  if (!data) return null;

  const voided = data.status === "ANULADA";

  return (
    <div className="page">
      <PageHeader
        title={`Factura #${data.number}`}
        description={`Orden #${data.orderNumber} · ${data.tableLabel} · ${formatDateTime(data.issuedAt)}`}
        back={{ to: "/invoices", label: "Facturas" }}
        meta={voided ? <Badge variant="bad">Anulada</Badge> : <Badge variant="ok">Emitida</Badge>}
        actions={
          <>
            <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>
              Imprimir
            </Button>
            {!voided && (
              <Button variant="danger" icon={<Ban size={16} />} onClick={() => setVoiding(true)}>
                Anular
              </Button>
            )}
          </>
        }
      />

      {voided && (
        <Notice tone="warn" title="Factura anulada: no cuenta como venta">
          <p>Motivo: {data.voidReason}</p>
          <p>
            {data.voidedAt ? `Anulada el ${formatDateTime(data.voidedAt)} · ` : ""}sus platos
            quedaron como pérdida y el inventario no se devolvió.
          </p>
        </Notice>
      )}

      <InvoiceSheet invoice={data} />

      <p className="form-note">
        <Link to={`/orders/${data.orderNumber}`}>Ver la orden #{data.orderNumber}</Link>
      </p>

      <VoidDialog
        invoice={voiding ? data : null}
        onClose={() => setVoiding(false)}
        onVoided={(updated) => {
          setVoiding(false);
          invoice.setData(updated);
          toast("success", `Factura #${updated.number} anulada`, "Ya no cuenta como venta.");
        }}
      />
    </div>
  );
}

/** La factura como hoja imprimible: líneas, subtotal, impuesto y total con doble raya. */
export function InvoiceSheet({ invoice }: { invoice: InvoiceDto }) {
  const voided = invoice.status === "ANULADA";
  return (
    <article
      className={`invoice${voided ? " invoice--void" : ""}`}
      aria-label={`Factura ${invoice.number}`}
    >
      <header className="invoice__head">
        <span className="invoice__number">Factura #{invoice.number}</span>
        <span className="invoice__legend">{invoice.legend}</span>
      </header>
      {voided && (
        // Dentro de la hoja para que salga también al imprimir (BR-37).
        <p className="invoice__void-mark">
          ANULADA{invoice.voidReason ? ` · ${invoice.voidReason}` : ""}
        </p>
      )}
      <table className="invoice__lines">
        <caption className="sr-only">Platos facturados</caption>
        <thead>
          <tr>
            <th scope="col">Plato</th>
            <th scope="col" className="num">
              Porciones
            </th>
            <th scope="col" className="num">
              Precio
            </th>
            <th scope="col" className="num">
              Importe
            </th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line) => (
            <tr key={line.orderLineId}>
              <td>{line.name}</td>
              <td className="num tabular">{line.portions}</td>
              <td className="num tabular">{formatMoney(line.unitPrice)}</td>
              <td className="num tabular">{formatMoney(line.lineSubtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ledger__rows invoice__totals">
        <div className="ledger__row">
          <dt>Subtotal</dt>
          <dd className="tabular">{formatMoney(invoice.subtotal)}</dd>
        </div>
        <div className="ledger__row">
          <dt>
            {/* La factura guarda la tasa aplicada, no por qué: "exento" sin inventar el motivo. */}
            {invoice.taxExempt
              ? "Impuesto: exento"
              : `Impuesto (${formatRate(invoice.taxRatePct)})`}
          </dt>
          <dd className="tabular">{formatMoney(invoice.taxAmount)}</dd>
        </div>
        <div className="ledger__row ledger__row--total">
          <dt>Total</dt>
          <dd className="tabular">{formatMoney(invoice.total)}</dd>
        </div>
      </dl>
    </article>
  );
}

/** "7.00" → "7 %"; "7.50" → "7.5 %". */
function formatRate(pct: string): string {
  return `${new Intl.NumberFormat("es-PA", { maximumFractionDigits: 2 }).format(Number(pct))} %`;
}

function VoidDialog({
  invoice,
  onClose,
  onVoided,
}: {
  invoice: InvoiceDto | null;
  onClose: () => void;
  onVoided: (invoice: InvoiceDto) => void;
}) {
  return (
    <Dialog
      open={invoice !== null}
      onClose={onClose}
      title={invoice ? `¿Anular la factura #${invoice.number}?` : "Anular factura"}
      description="No se borra: queda anulada con su motivo y sale de las ventas. Sus platos pasan a pérdida y el inventario no vuelve, porque ya se preparó. No se puede deshacer."
    >
      {invoice && (
        <VoidForm key={invoice.number} invoice={invoice} onCancel={onClose} onVoided={onVoided} />
      )}
    </Dialog>
  );
}

function VoidForm({
  invoice,
  onCancel,
  onVoided,
}: {
  invoice: InvoiceDto;
  onCancel: () => void;
  onVoided: (invoice: InvoiceDto) => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (reason.trim() === "") {
      setError("Escribe por qué se anula: queda en el registro.");
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      onVoided(await voidInvoice(invoice.number, reason.trim()));
    } catch (err) {
      const { byField, rest } = splitFieldErrors(err, { reason: "reason" });
      setError(byField.reason);
      setFormError(rest ?? null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit} noValidate aria-label="Anular factura">
      {formError && (
        <Notice tone="bad" role="alert" title="No se anuló la factura">
          {formError}
        </Notice>
      )}
      <Field
        label="Motivo"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={error}
        maxLength={200}
        autoComplete="off"
        placeholder="Se cobró a la mesa equivocada"
        data-autofocus
        required
      />
      <p className="form-note">
        Total que deja de contar: <span className="tabular">{formatMoney(invoice.total)}</span>.
      </p>
      <div className="form-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Volver
        </Button>
        <Button type="submit" variant="danger" loading={saving}>
          Anular factura
        </Button>
      </div>
    </form>
  );
}
