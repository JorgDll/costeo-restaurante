import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { carne, cebolla, culantro } from "../../test/fixtures";
import { IngredientPicker } from "./IngredientPicker";

function setup() {
  const onSelect = vi.fn();
  render(<IngredientPicker options={[carne, cebolla, culantro]} onSelect={onSelect} />);
  const input = screen.getByRole("combobox", { name: "Agregar ingrediente" });
  return { onSelect, input, user: userEvent.setup() };
}

/** Nombre accesible de la opción activa según aria-activedescendant. */
function activeOption(input: HTMLElement): string | undefined {
  const id = input.getAttribute("aria-activedescendant");
  return id ? (document.getElementById(id)?.textContent ?? undefined) : undefined;
}

describe("IngredientPicker: teclado del combobox (AC-UX-02, ARIA 1.2)", () => {
  it("al enfocar abre la lista y marca la primera opción con aria-activedescendant", async () => {
    const { input, user } = setup();
    await user.click(input);
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(activeOption(input)).toMatch(/Carne de res/);
    expect(screen.getByRole("option", { name: /Carne de res/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("ArrowDown avanza, ArrowUp retrocede y da la vuelta", async () => {
    const { input, user } = setup();
    await user.click(input);
    await user.keyboard("{ArrowDown}");
    expect(activeOption(input)).toMatch(/Cebolla/);
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(activeOption(input)).toMatch(/Culantro/);
  });

  it("Enter agrega la opción activa y limpia el campo", async () => {
    const { input, user, onSelect } = setup();
    await user.type(input, "ceb");
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith(cebolla);
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("Esc cierra la lista sin agregar nada", async () => {
    const { input, user, onSelect } = setup();
    await user.type(input, "car");
    expect(input).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(input).not.toHaveAttribute("aria-activedescendant");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("busca sin tildes y anuncia en una región viva ya montada cuando no hay resultados", async () => {
    const { input, user } = setup();
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await user.type(input, "zzz");
    expect(status).toHaveTextContent("Ningún ingrediente activo coincide con «zzz».");
  });
});
