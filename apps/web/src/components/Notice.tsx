import { AlertTriangle, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import "./notice.css";

type NoticeTone = "info" | "warn" | "bad";

interface NoticeProps {
  tone: NoticeTone;
  title: ReactNode;
  children?: ReactNode;
  /** Acción directa para resolverlo ("Registrar compra", "Reactivar"). */
  action?: ReactNode;
  /** `alert` para errores que acaban de ocurrir; por defecto no se anuncia. */
  role?: "alert" | "status";
}

const ICONS: Record<NoticeTone, ReactNode> = {
  info: <Info size={18} />,
  warn: <AlertTriangle size={18} />,
  bad: <XCircle size={18} />,
};

/**
 * Aviso en línea: dice qué pasa y cómo seguir (DESIGN.md §1.6, honestidad
 * ante datos faltantes). Icono + texto, nunca solo color (AC-UX-03).
 */
export function Notice({ tone, title, children, action, role }: NoticeProps) {
  return (
    <div className={`notice notice--${tone}`} role={role}>
      <span className="notice__icon" aria-hidden="true">
        {ICONS[tone]}
      </span>
      <div className="notice__body">
        <p className="notice__title">{title}</p>
        {children && <div className="notice__text">{children}</div>}
      </div>
      {action && <div className="notice__action">{action}</div>}
    </div>
  );
}
