import { describeError } from "../lib/errors";
import { Button } from "./Button";
import { Notice } from "./Notice";

interface RefreshErrorProps {
  /** El error de la última carga. */
  error: unknown;
  /** Qué no se pudo actualizar, en minúsculas: "la lista de platos". */
  what: string;
  onRetry: () => void;
}

/**
 * Falló una recarga pero hay datos de antes en pantalla (cambio de orden,
 * búsqueda, "ver más"). Se dice en voz alta y con salida: sin este aviso la
 * tabla vieja parecería la respuesta a lo que se pidió.
 */
export function RefreshError({ error, what, onRetry }: RefreshErrorProps) {
  return (
    <Notice
      tone="bad"
      role="alert"
      title={`No se pudo actualizar ${what}`}
      action={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      }
    >
      {describeError(error)} Lo que ves es lo último que se cargó.
    </Notice>
  );
}
