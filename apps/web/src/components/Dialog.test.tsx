import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISCARD_CHANGES_MESSAGE, Dialog } from "./Dialog";

function Harness({ dirty = false, autofocus = true }: { dirty?: boolean; autofocus?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Editar Cebolla"
        description="Los cambios recalculan los platos."
        dirty={dirty}
        footer={
          <button type="button" onClick={() => setOpen(false)}>
            Cancelar
          </button>
        }
      >
        <label>
          Nombre
          <input />
        </label>
        <label>
          Categoría
          <input data-autofocus={autofocus || undefined} />
        </label>
      </Dialog>
    </>
  );
}

/** Esc en un `<dialog>` modal dispara `cancel` (el navegador lo hace solo). */
function pressEscape() {
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Dialog (AC-UX-02)", () => {
  it("usa un h2 con nombre y descripción accesibles", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const dialog = screen.getByRole("dialog", { name: "Editar Cebolla" });
    expect(dialog).toHaveAccessibleDescription("Los cambios recalculan los platos.");
    expect(screen.getByRole("heading", { level: 2, name: "Editar Cebolla" })).toBeInTheDocument();
  });

  it("al abrir enfoca el elemento con data-autofocus, no el botón Cerrar", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    expect(screen.getByRole("textbox", { name: "Categoría" })).toHaveFocus();
  });

  it("sin data-autofocus enfoca el primer control del cuerpo", async () => {
    const user = userEvent.setup();
    render(<Harness autofocus={false} />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveFocus();
  });

  it("Esc cierra y el foco vuelve al botón que lo abrió", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Abrir" });
    await user.click(trigger);
    pressEscape();
    expect(screen.queryByRole("heading", { name: "Editar Cebolla" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("con cambios sin guardar, Esc y la X piden confirmación", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
    render(<Harness dirty />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));

    pressEscape();
    expect(confirm).toHaveBeenCalledWith(DISCARD_CHANGES_MESSAGE);
    expect(screen.getByRole("heading", { name: "Editar Cebolla" })).toBeInTheDocument();

    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("heading", { name: "Editar Cebolla" })).not.toBeInTheDocument();
  });

  it("sin cambios cierra sin preguntar", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Editar Cebolla" })).not.toBeInTheDocument();
  });
});
