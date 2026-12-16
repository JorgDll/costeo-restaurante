import { type AlertDto, type AlertStatus, type AlertType, visibleAlertTypes } from "@costeo/shared";
import { BellRing, Mail, MailX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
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
import { useAuth } from "../../lib/auth";
import { describeError } from "../../lib/errors";
import { useResource } from "../../lib/useResource";
import { formatMovementDate } from "../inventory/labels";
import { useAlertCount } from "./AlertCountContext";
import { listAlerts } from "./api";
import { TYPE_LABEL, targetLink } from "./labels";
import "./alerts.css";

type StatusFilter = AlertStatus | "ALL";
type TypeFilter = AlertType | "ALL";

const STATUS_FILTERS: Record<StatusFilter, string> = {
  ACTIVA: "Activas",
  RESUELTA: "Resueltas",
  ALL: "Todas",
};

const TYPE_FILTERS: Record<TypeFilter, string> = {
  ALL: "Todos los tipos",
  MARGEN_BAJO: "Margen",
  STOCK_BAJO: "Stock",
};

function StatusBadge({ alert }: { alert: AlertDto }) {
  if (alert.status === "RESUELTA") {
    return <Badge variant="ok">Resuelta</Badge>;
  }
  return <Badge variant={alert.type === "MARGEN_BAJO" ? "bad" : "warn"}>Activa</Badge>;
}

/**
 * Centro de alertas (S2, O4). Abre en lo que pide acción: las activas, con el
 * mensaje que dice qué pasó y un enlace directo al plato o al ingrediente. Las
 * resueltas quedan en el historial (BR-24). INVENTARIO solo ve las de stock
 * (BR-42): la API ya las recorta y aquí no se ofrece el filtro de margen.
 */
export function AlertsPage() {
  const { user } = useAuth();
  const { count: activeCount, refresh: refreshCount } = useAlertCount();
  const [status, setStatus] = useState<StatusFilter>("ACTIVA");
  const [type, setType] = useState<TypeFilter>("ALL");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AlertDto[]>([]);

  const canFilterType = user !== null && visibleAlertTypes(user.role).length > 1;
  const isAdmin = user?.role === "ADMIN";

  // Cambiar de filtro vuelve a la primera página y vacía lo acumulado, en el mismo cambio de estado.
  const changeStatus = (next: StatusFilter) => {
    setStatus(next);
    setPage(1);
    setRows([]);
  };
  const changeType = (next: TypeFilter) => {
    setType(next);
    setPage(1);
    setRows([]);
  };

  const alerts = useResource(
    (signal) =>
      listAlerts(
        {
          ...(status === "ALL" ? {} : { status }),
          ...(type === "ALL" ? {} : { type }),
        },
        page,
        signal,
      ),
    [status, type, page],
    { keepPrevious: true },
  );

  // Se acumulan las páginas ya cargadas ("Ver alertas anteriores"); la primera reemplaza.
  useEffect(() => {
    const data = alerts.data;
    if (data === undefined) return;
    setRows((current) => {
      if (data.page === 1) return data.data;
      const seen = new Set(current.map((row) => row.id));
      return [...current, ...data.data.filter((row) => !seen.has(row.id))];
    });
  }, [alerts.data]);

  // El contador de la navegación se pone al día cada vez que se abre o se filtra la lista.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando llegan datos nuevos.
  useEffect(() => {
    if (alerts.data !== undefined) refreshCount();
  }, [alerts.data]);

  const loaded = alerts.data !== undefined;
  const total = alerts.data?.total ?? 0;

  const description = useMemo(() => {
    if (activeCount === null) return "Lo que necesita tu atención: margen y stock.";
    if (activeCount === 0) return "Todo en orden: no hay alertas activas.";
    return `${activeCount} ${activeCount === 1 ? "alerta activa" : "alertas activas"} que piden acción.`;
  }, [activeCount]);

  return (
    <div className="page">
      <PageHeader title="Alertas" description={description} />

      <div className="list-toolbar">
        <fieldset className="filter-chips">
          <legend className="sr-only">Estado</legend>
          {(Object.keys(STATUS_FILTERS) as StatusFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              className="filter-chip"
              aria-pressed={status === key}
              onClick={() => changeStatus(key)}
            >
              {STATUS_FILTERS[key]}
            </button>
          ))}
        </fieldset>
        {canFilterType && (
          <fieldset className="filter-chips">
            <legend className="sr-only">Tipo</legend>
            {(Object.keys(TYPE_FILTERS) as TypeFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                className="filter-chip"
                aria-pressed={type === key}
                onClick={() => changeType(key)}
              >
                {TYPE_FILTERS[key]}
              </button>
            ))}
          </fieldset>
        )}
      </div>

      {alerts.loading && !loaded && <TableSkeleton rows={4} cols={4} />}

      {alerts.error != null && !loaded && (
        <ErrorState
          title="No pudimos cargar las alertas"
          message={describeError(alerts.error)}
          onRetry={alerts.reload}
        />
      )}

      {alerts.error != null && loaded && (
        <RefreshError error={alerts.error} what="las alertas" onRetry={alerts.reload} />
      )}

      {loaded && total === 0 && (
        <EmptyState
          icon={<BellRing />}
          title={status === "ACTIVA" ? "Sin alertas activas" : "No hay alertas con este filtro"}
          description={
            status === "ACTIVA"
              ? "Te avisamos aquí y por correo cuando un plato baje de su margen mínimo o un ingrediente llegue a su stock mínimo."
              : "Cuando una alerta se resuelva sola quedará en el historial."
          }
        />
      )}

      {rows.length > 0 && (
        <>
          <p className="sr-only" aria-live="polite">
            {total} {total === 1 ? "alerta" : "alertas"} en la lista
          </p>
          <Table
            caption="Alertas de margen y de stock"
            data={rows}
            rowKey={(alert) => alert.id}
            rowClassName={(alert) => (alert.status === "RESUELTA" ? "row--inactive" : undefined)}
            columns={[
              {
                key: "what",
                header: "Qué pasa",
                render: (alert) => {
                  const link = targetLink(alert);
                  return (
                    <div className="cell-title">
                      {link ? (
                        <Link to={link.to} className="cell-title__link">
                          {alert.targetName}
                        </Link>
                      ) : (
                        <span className="cell-title__link">{alert.targetName}</span>
                      )}
                      <span className="alert-message">{alert.message}</span>
                      {link && alert.status === "ACTIVA" && (
                        <Link to={link.to} className="alert-action">
                          {link.label}
                        </Link>
                      )}
                    </div>
                  );
                },
              },
              {
                key: "type",
                header: "Tipo",
                render: (alert) => <Badge variant="neutral">{TYPE_LABEL[alert.type]}</Badge>,
              },
              {
                key: "since",
                header: "Desde",
                render: (alert) => (
                  <span className="cell-stack alert-dates">
                    <span className="tabular">{formatMovementDate(alert.triggeredAt)}</span>
                    {alert.resolvedAt !== null && (
                      <span className="cell-stack__sub tabular">
                        Resuelta {formatMovementDate(alert.resolvedAt)}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Estado",
                render: (alert) => <StatusBadge alert={alert} />,
              },
              ...(isAdmin
                ? [
                    {
                      key: "email",
                      header: "Correo",
                      render: (alert: AlertDto) =>
                        alert.emailSent === true ? (
                          <span className="alert-mail alert-mail--sent">
                            <Mail size={14} aria-hidden="true" />
                            Enviado
                          </span>
                        ) : (
                          <span className="alert-mail alert-mail--pending">
                            <MailX size={14} aria-hidden="true" />
                            Sin enviar
                          </span>
                        ),
                    },
                  ]
                : []),
            ]}
          />
          {rows.length < total && (
            <Button
              variant="ghost"
              size="sm"
              loading={alerts.loading}
              onClick={() => setPage((p) => p + 1)}
              className="history-more"
            >
              Ver alertas anteriores ({total - rows.length})
            </Button>
          )}
        </>
      )}
    </div>
  );
}
