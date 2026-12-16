import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Select } from "./Select";

/**
 * Pruebas para Select.
 */

const options = [
  { value: "g", label: "Gramos" },
  { value: "ml", label: "Mililitros" },
  { value: "u", label: "Unidades" },
];

describe("Select", () => {
  it("renderiza el label y las opciones", () => {
    render(<Select label="Unidad" options={options} />);
    expect(screen.getByLabelText("Unidad")).toBeInTheDocument();
    expect(screen.getByText("Gramos")).toBeInTheDocument();
    expect(screen.getByText("Mililitros")).toBeInTheDocument();
    expect(screen.getByText("Unidades")).toBeInTheDocument();
  });

  it("muestra el placeholder si se proporciona", () => {
    render(<Select label="Unidad" options={options} placeholder="Selecciona…" />);
    expect(screen.getByText("Selecciona…")).toBeInTheDocument();
  });

  it("muestra el error con role='alert'", () => {
    render(<Select label="Unidad" options={options} error="Campo obligatorio" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Campo obligatorio");
  });

  it("asocia aria-invalid al select con error", () => {
    render(<Select label="Unidad" options={options} error="Error" />);
    expect(screen.getByLabelText("Unidad")).toHaveAttribute("aria-invalid", "true");
  });

  it("muestra hint cuando no hay error", () => {
    render(<Select label="Unidad" options={options} hint="Selecciona la unidad base" />);
    expect(screen.getByText("Selecciona la unidad base")).toBeInTheDocument();
  });

  it("no muestra hint cuando hay error", () => {
    render(
      <Select label="Unidad" options={options} error="Error" hint="Este hint no aparece" />,
    );
    expect(screen.queryByText("Este hint no aparece")).not.toBeInTheDocument();
  });
});
