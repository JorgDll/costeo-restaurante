import type { IngredientDto } from "@costeo/shared";
import { Plus, Search } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { formatUnitCost, unitLabel } from "../../lib/format";

interface IngredientPickerProps {
  /** Ingredientes que se pueden agregar (activos y aún no usados en la receta). */
  options: IngredientDto[];
  onSelect: (ingredient: IngredientDto) => void;
}

const MAX_RESULTS = 8;

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Combobox con autocompletado para armar recetas (DESIGN.md §8,
 * `IngredientPicker`; patrón ARIA 1.2 "combobox con lista"). Flechas para
 * moverse, Enter para agregar, Esc para cerrar.
 */
export function IngredientPicker({ options, onSelect }: IngredientPickerProps) {
  const inputId = useId();
  const listId = useId();
  const hintId = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const q = fold(text.trim());
    const matches = q
      ? options.filter((o) => fold(o.name).includes(q) || fold(o.category).includes(q))
      : options;
    return matches.slice(0, MAX_RESULTS);
  }, [options, text]);

  const choose = (ingredient: IngredientDto) => {
    onSelect(ingredient);
    setText("");
    setActive(0);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (results.length === 0 ? 0 : (i + 1) % results.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (results.length === 0 ? 0 : (i - 1 + results.length) % results.length));
    } else if (event.key === "Enter") {
      if (open && results[active]) {
        event.preventDefault();
        choose(results[active]);
      }
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      }
    }
  };

  const expanded = open && results.length > 0;
  const activeId = expanded ? `${listId}-${results[active]?.id}` : undefined;

  return (
    <div className="picker">
      <label htmlFor={inputId} className="field__label">
        Agregar ingrediente
      </label>
      <div className="picker__control">
        <span className="picker__icon" aria-hidden="true">
          <Search size={16} />
        </span>
        <input
          id={inputId}
          className="field__input picker__input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-describedby={hintId}
          autoComplete="off"
          placeholder="Escribe: carne, cebolla, arroz…"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
      </div>
      <p id={hintId} className="field__hint">
        {options.length === 0
          ? "Ya agregaste todos los ingredientes activos."
          : "Solo aparecen ingredientes activos que aún no están en la receta."}
      </p>
      <div
        id={listId}
        role="listbox"
        aria-label="Ingredientes"
        className="picker__list"
        hidden={!expanded}
      >
        {expanded &&
          results.map((ing, index) => (
            // Patrón ARIA combobox: el foco se queda en el input (aria-activedescendant) y
            // el teclado lo maneja onKeyDown del input; las opciones no reciben foco.
            // biome-ignore lint/a11y/useFocusableInteractive: opción de listbox con aria-activedescendant.
            // biome-ignore lint/a11y/useKeyWithClickEvents: el teclado se atiende en el combobox.
            <div
              key={ing.id}
              id={`${listId}-${ing.id}`}
              role="option"
              aria-selected={index === active}
              className="picker__option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(ing)}
              onMouseEnter={() => setActive(index)}
            >
              <span className="picker__option-main">
                <Plus size={14} aria-hidden="true" />
                <span>{ing.name}</span>
                <span className="picker__option-sub">{ing.category}</span>
              </span>
              <span className="picker__option-cost tabular">
                {ing.effectiveUnitCost === null
                  ? "sin precio"
                  : `${formatUnitCost(ing.effectiveUnitCost)}/${unitLabel(ing.baseUnit)}`}
              </span>
            </div>
          ))}
      </div>
      {/* Región viva siempre montada: los lectores de pantalla solo anuncian
          cambios dentro de una región que ya existía. */}
      <p className="picker__none" role="status">
        {open && text.trim() !== "" && results.length === 0
          ? `Ningún ingrediente activo coincide con «${text.trim()}».`
          : ""}
      </p>
    </div>
  );
}
