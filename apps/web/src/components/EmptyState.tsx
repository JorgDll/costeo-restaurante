import type { ReactNode } from "react";
import { Button } from "./Button";
import "./empty-state.css";

interface EmptyStateProps {
  /** Icono principal */
  icon?: ReactNode;
  /** Título */
  title: string;
  /** Descripción */
  description?: string;
  /** Texto del botón de acción (opcional) */
  actionLabel?: string;
  /** Callback del botón */
  onAction?: () => void;
}

/**
 * Estado vacío: explica qué va aquí y ofrece la acción para empezar.
 * Según DESIGN.md §8: "Registra tu primer ingrediente".
 */
export function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon && (
        <div className="empty-state__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="empty-state__title">{title}</h3>
      {description && <p className="empty-state__description">{description}</p>}
      {actionLabel && onAction && (
        <Button variant="primary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
