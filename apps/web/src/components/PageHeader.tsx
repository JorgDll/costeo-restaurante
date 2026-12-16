import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import "./page-header.css";

interface PageHeaderProps {
  title: ReactNode;
  /** Una línea que responde "¿qué hay aquí?" o da la conclusión. */
  description?: ReactNode;
  /** Acción principal (y como mucho una secundaria). */
  actions?: ReactNode;
  /** Enlace de regreso a la lista (patrón lista → detalle). */
  back?: { to: string; label: string };
  /** Contenido bajo el título (chips de estado, etc.). */
  meta?: ReactNode;
}

/** Encabezado de pantalla: título, conclusión breve y la acción principal. */
export function PageHeader({ title, description, actions, back, meta }: PageHeaderProps) {
  return (
    <header className="page-header">
      {back && (
        <Link to={back.to} className="page-header__back">
          <ArrowLeft size={16} aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="page-header__row">
        <div className="page-header__text">
          <h1 className="page-header__title">{title}</h1>
          {meta && <div className="page-header__meta">{meta}</div>}
          {description && <p className="page-header__description">{description}</p>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
    </header>
  );
}
