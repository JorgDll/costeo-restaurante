import type { ButtonHTMLAttributes, ReactNode } from "react";
import "./button.css";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

/**
 * Botón reutilizable.
 *
 * Variantes:
 * - primary: acción principal (acento)
 * - secondary: acciones secundarias
 * - ghost: sin fondo, para menús
 * - danger: acciones destructivas
 *
 * Accesibilidad:
 * - Foco visible (heredado del CSS global)
 * - Estados loading/desactivado con aria
 */
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`btn btn--${variant} btn--${size} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading}
      {...props}
    >
      {icon && (
        <span className="btn__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children && <span className="btn__label">{children}</span>}
      {loading && <span className="btn__spinner" aria-hidden="true" />}
    </button>
  );
}
