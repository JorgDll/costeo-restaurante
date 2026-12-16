import "./alerts.css";
import { useAlertCount } from "./AlertCountContext";

/** Más de esto se escribe "99+" para no romper el ancho de la navegación. */
const MAX_SHOWN = 99;

/**
 * Contador de alertas activas junto al ítem "Alertas" de la navegación. Con
 * cero (o sin dato) no se muestra. El texto oculto lo lee el lector de
 * pantalla ("3 alertas activas"): el número solo no dice qué cuenta.
 */
export function NavCount({ className = "" }: { className?: string }) {
  const { count } = useAlertCount();
  if (count === null || count <= 0) return null;
  const shown = count > MAX_SHOWN ? `${MAX_SHOWN}+` : String(count);
  return (
    <span className={`nav-count tabular ${className}`.trim()}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">
        {count === 1 ? "1 alerta activa" : `${count} alertas activas`}
      </span>
    </span>
  );
}
