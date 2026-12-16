import { type SelectHTMLAttributes, useId } from "react";
import "./field.css";

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  label: string;
  options: Option[];
  error?: string;
  hint?: string;
  placeholder?: string;
}

/**
 * Select reutilizable con label, error y hint.
 * Mismo estilo que Field para consistencia visual.
 */
export function Select({
  label,
  options,
  error,
  hint,
  placeholder,
  className = "",
  id: idProp,
  ...props
}: SelectProps) {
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
        <select
          id={id}
          className="field__input field__select"
          aria-invalid={!!error}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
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
