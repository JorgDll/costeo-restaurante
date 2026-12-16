import { AlertTriangle, CheckCircle, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import "./badge.css";

type BadgeVariant = "ok" | "warn" | "bad" | "info" | "neutral";

interface BadgeProps {
  /** Variante visual */
  variant: BadgeVariant;
  /** Texto del badge */
  children: ReactNode;
  /** Icono personalizado (si no se pasa, usa el por defecto) */
  icon?: ReactNode;
}

/**
 * Badge de estado.
 *
 * - Siempre incluye texto (no solo color) — WCAG AA
 * - Icono por defecto según variante
 * - Variantes: ok (verde), warn (ámbar), bad (rojo), info, neutral
 */
export function Badge({ variant, children, icon }: BadgeProps) {
  const defaultIcons: Record<BadgeVariant, ReactNode> = {
    ok: <CheckCircle size={14} />,
    warn: <AlertTriangle size={14} />,
    bad: <XCircle size={14} />,
    info: <Info size={14} />,
    neutral: null,
  };

  const displayIcon = icon ?? defaultIcons[variant];

  return (
    <span className={`badge badge--${variant}`}>
      {displayIcon && (
        <span className="badge__icon" aria-hidden="true">
          {displayIcon}
        </span>
      )}
      <span className="badge__text">{children}</span>
    </span>
  );
}

/**
 * Badge específico para margen de un plato.
 * Según BR-18 y AC-S1-06: margen = (precio - costo) / precio × 100
 * - "Bajo el mínimo" si < minMarginPct
 * - "Cerca del mínimo" si está dentro de 5 pp del mínimo
 * - "Bien" si está por encima
 */
export function MarginBadge({ margin, minMargin }: { margin: number; minMargin: number }) {
  if (margin < minMargin) {
    return <Badge variant="bad">Bajo el mínimo</Badge>;
  }
  if (margin < minMargin + 5) {
    return <Badge variant="warn">Cerca del mínimo</Badge>;
  }
  return <Badge variant="ok">Bien</Badge>;
}

/**
 * Badge específico para stock.
 * Según BR-23: alerta cuando stock ≤ mínimo.
 */
export function StockBadge({ stock, minimum }: { stock: number; minimum: number }) {
  if (stock <= minimum) {
    return <Badge variant="bad">Stock bajo</Badge>;
  }
  if (stock <= minimum * 1.2) {
    return <Badge variant="warn">Cerca del mínimo</Badge>;
  }
  return <Badge variant="ok">Disponible</Badge>;
}
