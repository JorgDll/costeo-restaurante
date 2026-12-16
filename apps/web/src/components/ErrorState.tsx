import type { ReactNode } from "react";
import { Button } from "./Button";
import "./error-state.css";

interface ErrorStateProps {
  /** Icono (opcional, por defecto AlertTriangle) */
  icon?: ReactNode;
  /** Título del error */
  title?: string;
  /** Mensaje de error */
  message: string;
  /** Callback para reintentar */
  onRetry?: () => void;
}

/**
 * Estado de error: muestra el mensaje y opción de reintentar.
 */
export function ErrorState({ icon, title = "Algo salió mal", message, onRetry }: ErrorStateProps) {
  return (
    <div className="error-state" role="alert">
      {icon && (
        <div className="error-state__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="error-state__title">{title}</h3>
      <p className="error-state__message">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
