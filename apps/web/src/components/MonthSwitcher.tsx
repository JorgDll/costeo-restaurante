import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonth, shiftMonth } from "../lib/months";
import "./month-switcher.css";

interface MonthSwitcherProps {
  /** Mes mostrado, "2026-12". */
  month: string;
  onChange: (month: string) => void;
  /** Último mes elegible (por defecto el mes en curso): no tiene sentido planillar el futuro. */
  max?: string;
  /** Nombre del grupo para lectores de pantalla. */
  label?: string;
}

/**
 * Selector de mes con flechas. Evita `<input type="month">`, que no existe en
 * todos los navegadores de escritorio; con dos botones y el mes escrito a la
 * vista no hay nada que adivinar.
 */
export function MonthSwitcher({ month, onChange, max, label = "Mes" }: MonthSwitcherProps) {
  const atMax = max !== undefined && month >= max;
  return (
    <fieldset className="month-switcher">
      <legend className="sr-only">{label}</legend>
      <button
        type="button"
        className="month-switcher__button"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="Mes anterior"
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <output className="month-switcher__value" aria-live="polite">
        {formatMonth(month)}
      </output>
      <button
        type="button"
        className="month-switcher__button"
        onClick={() => onChange(shiftMonth(month, 1))}
        disabled={atMax}
        aria-label="Mes siguiente"
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </fieldset>
  );
}
