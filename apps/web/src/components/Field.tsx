import { type InputHTMLAttributes, type ReactNode, type Ref, useId } from "react";
import "./field.css";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  /** Slot para icono a la izquierda */
  icon?: ReactNode;
  /** Ref al `<input>` (React 19 pasa `ref` como prop). */
  ref?: Ref<HTMLInputElement>;
  /** Texto pegado a la derecha del campo, p. ej. la unidad ("g", "%"). */
  suffix?: ReactNode;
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
  suffix,
  className = "",
  id: idProp,
  ...props
}: FieldProps) {
  const autoId = useId();
  const id = idProp || autoId;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div
      className={`field ${error ? "field--error" : ""} ${suffix ? "field--suffix" : ""} ${className}`
        .replace(/\s+/g, " ")
        .trim()}
    >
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
          aria-describedby={
            [error && errorId, hint && hintId].filter(Boolean).join(" ") || undefined
          }
          {...props}
        />
        {suffix && (
          <span className="field__suffix" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      {error && (
        <p id={errorId} className="field__error" role="alert">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}
