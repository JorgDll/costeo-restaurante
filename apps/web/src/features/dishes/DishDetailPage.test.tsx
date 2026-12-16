import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { culantro, dishDetail, withoutPricing } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { DishDetailPage } from "./DishDetailPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

const detail = dishDetail();
const base = `/dishes/${detail.id}`;

function renderPage() {
  return renderRoute(<DishDetailPage />, "/dishes/:id", base);
}

describe("DishDetailPage como ADMIN", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  });

  it("O1: la cuenta (precio − costo = te deja), el margen, el sugerido y el desglose", async () => {
    mockApi({ [`GET ${base}`]: { body: detail } });
    renderPage();
    const account = await screen.findByRole("region", { name: "Cuenta del plato" });
    expect(within(account).getByText("$7.50")).toBeInTheDocument();
    expect(within(account).getByText("$2.72")).toBeInTheDocument();
    expect(within(account).getByText("$4.78")).toBeInTheDocument();
    expect(within(account).getByText(/63\.7/)).toBeInTheDocument();
    expect(within(account).getByText("Buen margen")).toBeInTheDocument();
    expect(within(account).getByText(/no lo vendas a menos de \$3\.89/)).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Costo de cada ingrediente por porción" });
    const carneRow = within(table).getByRole("row", { name: /Carne de res/ });
    expect(within(carneRow).getByText("$2.64")).toBeInTheDocument();
    expect(within(carneRow).getByText("merma 10 %")).toBeInTheDocument();
    // Del que más pesa al que menos: la carne va primero.
    expect(within(table).getAllByRole("row")[1]).toBe(carneRow);
  });

  it("BR-08: costo incompleto dice qué falta, con enlace para registrar el precio", async () => {
    mockApi({
      [`GET ${base}`]: {
        body: dishDetail({
          costStatus: "INCOMPLETO",
          cost: null,
          grossProfit: null,
          margin: null,
          suggestedPrice: null,
          missing: [{ ingredientId: culantro.id, name: "Culantro" }],
        }),
      },
    });
    renderPage();
    expect(await screen.findByText("Costo incompleto: faltan precios")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Culantro" })).toHaveAttribute(
      "href",
      `/ingredients/${culantro.id}`,
    );
    expect(screen.getAllByText("Costo incompleto").length).toBeGreaterThan(0);
  });

  it("BR-12: activar sin receta (422) explica qué hacer y ofrece armarla", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: {
        body: dishDetail({
          active: false,
          lines: [],
          costStatus: "INCOMPLETO",
          cost: null,
          margin: null,
          grossProfit: null,
          suggestedPrice: null,
        }),
      },
      [`PATCH ${base}`]: apiError(
        422,
        "BUSINESS_RULE",
        "Un plato sin ingredientes no puede activarse para la venta.",
        [{ rule: "BR-12", message: "x" }],
      ),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Ponerlo a la venta" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Primero arma su receta");
    await user.click(within(alert).getByRole("button", { name: "Armar receta" }));
    expect(screen.getByTestId("location")).toHaveTextContent(`${base}/recipe`);
  });

  it("BR-16: editar el precio actualiza la cuenta con la respuesta de la API", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: detail },
      [`PATCH ${base}`]: {
        body: dishDetail({ salePrice: "8.00", grossProfit: "5.28", margin: "66.0" }),
      },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nombre y precio" }));
    const price = screen.getByRole("textbox", { name: "Precio de venta, sin impuesto" });
    await user.clear(price);
    await user.type(price, "8.00");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ salePrice: "8.00" }),
    );
    expect(await screen.findByText("$5.28")).toBeInTheDocument();
  });
});

describe("DishDetailPage como INVENTARIO (BR-42, AC-AUTH-04)", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
  });

  it("muestra el costo y el desglose sin precio, ganancia, margen ni sugerido", async () => {
    mockApi({ [`GET ${base}`]: { body: withoutPricing(detail) } });
    renderPage();
    const cost = await screen.findByRole("region", { name: "Costo del plato" });
    expect(within(cost).getByText("$2.72")).toBeInTheDocument();
    expect(screen.queryByText("Lo vendes a")).not.toBeInTheDocument();
    expect(screen.queryByText(/margen/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\$7\.50/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nombre y precio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ponerlo a la venta" })).not.toBeInTheDocument();
    // Puede editar la receta (BR-42: recetas E).
    expect(screen.getByRole("button", { name: "Editar receta" })).toBeInTheDocument();
  });
});
