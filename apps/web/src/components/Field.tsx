import { type InputHTMLAttributes, type ReactNode, useId } from "react";
import "./field.css";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  /** Slot para icono a la izquierda */
  icon?: ReactNode;
}

/**
 * Campo de formulario con label, error y hint.
 *
 * Accesibilidad:
 * - Label explícito con htmlFor
 * - Error asociado con aria-describedby y aria-invalid
 * - ID generado automáticamente con useId()
 */
export function Field({
  label,
  error,
  hint,
  icon,
  className = "",
  id: idProp,
  ...props
}: FieldProps) {
  const autoId = useId();
  const id = idProp || autoId;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div className={`field ${error ? "field--error" : ""} ${className}`.trim()}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <div className="field__input-wrapper">
        {icon && (
          <span className="field__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          id={id}
          className="field__input"
          aria-invalid={!!error}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          {...props}
        />
      </div>
      {error && (
        <p id={errorId} className="field__error" role="alert">
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}
