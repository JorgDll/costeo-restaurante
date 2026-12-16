import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import "./dialog.css";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Texto breve bajo el título. */
  description?: ReactNode;
  children: ReactNode;
  /** Botones del pie (se alinean a la derecha). */
  footer?: ReactNode;
  /**
   * Hay cambios sin guardar: cerrar con Esc o con la X pide confirmación
   * para no perder lo escrito. El botón "Cancelar" del formulario cierra sin
   * preguntar porque es una decisión explícita.
   */
  dirty?: boolean;
}

export const DISCARD_CHANGES_MESSAGE = "¿Cerrar sin guardar? Se perderá lo que escribiste.";

/**
 * Diálogo modal con `<dialog>` nativo y `showModal()` (DESIGN.md §10): el
 * navegador vuelve inerte la página, contiene el foco y cierra con Esc.
 *
 * Foco: al abrir va al elemento marcado con `data-autofocus` (o al primer
 * control del cuerpo), nunca al botón "Cerrar"; al cerrar vuelve al elemento
 * que lo abrió. El `autoFocus` de React no sirve aquí porque corre antes de
 * `showModal()`, cuando el diálogo todavía no es enfocable.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dirty = false,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      initialFocusTarget(dialog)?.focus();
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      restoreFocus(returnFocusRef);
    }
  }, [open]);

  // Si el diálogo se desmonta abierto (p. ej. al navegar), el foco vuelve igual.
  useEffect(() => () => restoreFocus(returnFocusRef), []);

  const requestClose = () => {
    if (dirty && !window.confirm(DISCARD_CHANGES_MESSAGE)) return;
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      {open && (
        <div className="dialog__panel">
          <header className="dialog__header">
            <div>
              <h2 id={titleId} className="dialog__title">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="dialog__description">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              className="dialog__close"
              onClick={requestClose}
              aria-label="Cerrar"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="dialog__body">{children}</div>
          {footer && <footer className="dialog__footer">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

const FOCUSABLE =
  "input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]";

function initialFocusTarget(dialog: HTMLDialogElement): HTMLElement | null {
  return (
    dialog.querySelector<HTMLElement>("[data-autofocus]") ??
    dialog.querySelector<HTMLElement>(`.dialog__body :is(${FOCUSABLE})`) ??
    dialog.querySelector<HTMLElement>(`.dialog__footer :is(${FOCUSABLE})`)
  );
}

/** Devuelve el foco una sola vez al elemento que abrió el diálogo, si sigue en la página. */
function restoreFocus(ref: { current: HTMLElement | null }) {
  const target = ref.current;
  ref.current = null;
  if (target?.isConnected) target.focus();
}
