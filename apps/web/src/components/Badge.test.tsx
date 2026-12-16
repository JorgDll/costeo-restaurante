import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, MarginBadge, StockBadge } from "./Badge";

/**
 * Pruebas para Badge, MarginBadge y StockBadge.
 */

describe("Badge", () => {
  it("renderiza el texto del badge", () => {
    render(<Badge variant="ok">Bien</Badge>);
    expect(screen.getByText("Bien")).toBeInTheDocument();
  });

  it("aplica la variante como clase CSS", () => {
    const { container } = render(<Badge variant="warn">Cerca</Badge>);
    const badge = container.querySelector(".badge--warn");
    expect(badge).toBeInTheDocument();
  });

  it("usa el icono por defecto de la variante", () => {
    const { container } = render(<Badge variant="bad">Bajo</Badge>);
    // El icono debe estar marcado como aria-hidden
    const icon = container.querySelector(".badge__icon");
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("admite un icono personalizado", () => {
    render(
      <Badge variant="ok" icon={<span data-testid="custom-icon">✓</span>}>
        OK
      </Badge>,
    );
    expect(screen.getByTestId("custom-icon")).toBeInTheDocument();
  });
});

describe("MarginBadge (BR-18)", () => {
  it("muestra 'Bajo el mínimo' si el margen es menor al mínimo", () => {
    render(<MarginBadge margin={10} minMargin={30} />);
    expect(screen.getByText("Bajo el mínimo")).toBeInTheDocument();
  });

  it("muestra 'Cerca del mínimo' si está dentro de 5 pp", () => {
    render(<MarginBadge margin={32} minMargin={30} />);
    expect(screen.getByText("Cerca del mínimo")).toBeInTheDocument();
  });

  it("muestra 'Bien' si el margen supera el mínimo + 5 pp", () => {
    render(<MarginBadge margin={40} minMargin={30} />);
    expect(screen.getByText("Bien")).toBeInTheDocument();
  });
});

describe("StockBadge (BR-23)", () => {
  it("muestra 'Stock bajo' si stock ≤ mínimo", () => {
    render(<StockBadge stock={5} minimum={5} />);
    expect(screen.getByText("Stock bajo")).toBeInTheDocument();
  });

  it("muestra 'Cerca del mínimo' si stock ≤ mínimo × 1.2", () => {
    render(<StockBadge stock={6} minimum={5} />);
    expect(screen.getByText("Cerca del mínimo")).toBeInTheDocument();
  });

  it("muestra 'Disponible' si stock > mínimo × 1.2", () => {
    render(<StockBadge stock={10} minimum={5} />);
    expect(screen.getByText("Disponible")).toBeInTheDocument();
  });
});
