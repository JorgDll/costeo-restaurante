import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "./ErrorState";

/**
 * Pruebas para ErrorState.
 */

describe("ErrorState", () => {
  it("muestra el mensaje de error", () => {
    render(<ErrorState message="No se encontraron datos" />);
    expect(screen.getByText("No se encontraron datos")).toBeInTheDocument();
  });

  it("tiene role='alert'", () => {
    render(<ErrorState message="Error" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("muestra el título por defecto", () => {
    render(<ErrorState message="Error" />);
    expect(screen.getByText("Algo salió mal")).toBeInTheDocument();
  });

  it("acepta un título personalizado", () => {
    render(<ErrorState title="Sin conexión" message="Revisa tu red" />);
    expect(screen.getByText("Sin conexión")).toBeInTheDocument();
  });

  it("muestra el botón de reintentar cuando se pasa onRetry", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState message="Error" onRetry={onRetry} />);

    const button = screen.getByRole("button", { name: /reintentar/i });
    expect(button).toBeInTheDocument();

    await user.click(button);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("no muestra botón si no se pasa onRetry", () => {
    render(<ErrorState message="Error" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
