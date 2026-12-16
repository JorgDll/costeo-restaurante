import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { dish, page, sancocho } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { NewOrderPage } from "./NewOrderPage";
import { order, ROPA_VIEJA_ID } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
});

const ropaVieja = dish();
const patacones = dish({
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  name: "Patacones con queso",
  category: "Entradas",
  salePrice: "3.50",
});
const inactive = dish({
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  name: "Bistec",
  active: false,
});

function renderPage() {
  return renderRoute(<NewOrderPage />, "/orders/new", "/orders/new");
}

describe("WT-ORD-01: tomar una orden", () => {
  it("BR-36: solo ofrece platos activos con costo completo y cuenta los que faltan", async () => {
    mockApi({ "GET /dishes": { body: page([ropaVieja, patacones, sancocho, inactive]) } });
    renderPage();

    const menu = await screen.findByRole("list", { name: "Carta" });
    expect(within(menu).getByRole("button", { name: /Agregar Ropa vieja/ })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: /Agregar Patacones/ })).toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: /Sancocho/ })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("button", { name: /Bistec/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/2 platos no aparecen porque están desactivados o les falta costo/),
    ).toBeInTheDocument();
  });

  it("suma porciones con los botones, estima el total y envía la orden", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /dishes": { body: page([ropaVieja, patacones]) },
      "POST /orders": { status: 201, body: order() },
    });
    renderPage();

    await user.click(await screen.findByRole("button", { name: /Agregar Ropa vieja/ }));
    await user.click(screen.getByRole("button", { name: "Una porción más de Ropa vieja" }));
    await user.click(screen.getByRole("button", { name: /Agregar Patacones/ }));
    await user.click(screen.getByRole("button", { name: "Quitar Patacones con queso" }));

    const ticket = screen.getByRole("region", { name: "La orden" });
    expect(within(ticket).getByLabelText("Porciones de Ropa vieja")).toHaveTextContent("2");
    expect(within(ticket).getAllByText("$15.00").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Guardar orden" }));
    expect(await screen.findByText("Escribe la mesa o un nombre para la orden.")).toBeVisible();

    await user.type(screen.getByLabelText("Mesa"), "Mesa 4");
    await user.click(screen.getByRole("button", { name: "Guardar orden" }));

    expect(await screen.findByTestId("location")).toHaveTextContent("/orders/1043");
    const post = api.calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({
      tableLabel: "Mesa 4",
      lines: [{ dishId: ROPA_VIEJA_ID, portions: 2 }],
    });
  });

  it("BR-36: explica el 422 por plato con el enlace para completarlo", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /dishes": { body: page([ropaVieja]) },
      "POST /orders": apiError(422, "BUSINESS_RULE", "Plato no vendible (BR-36).", [
        {
          rule: "BR-36",
          dishId: ROPA_VIEJA_ID,
          dish: "Ropa vieja",
          problem: "COSTO_INCOMPLETO",
          missing: ["Culantro"],
          message: "Costo incompleto",
        },
      ]),
    });
    renderPage();

    await user.type(await screen.findByLabelText("Mesa"), "Mesa 2");
    await user.click(screen.getByRole("button", { name: /Agregar Ropa vieja/ }));
    await user.click(screen.getByRole("button", { name: "Guardar orden" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Hay platos que no se pueden vender");
    expect(alert).toHaveTextContent("falta el precio de Culantro");
    expect(within(alert).getByRole("link", { name: "Completar receta" })).toHaveAttribute(
      "href",
      `/dishes/${ROPA_VIEJA_ID}`,
    );
  });
});
