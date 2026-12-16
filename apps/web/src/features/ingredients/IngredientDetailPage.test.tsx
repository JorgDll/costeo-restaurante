import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { carne, page, purchase } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { IngredientDetailPage } from "./IngredientDetailPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
});

const base = `/ingredients/${carne.id}`;

function renderPage() {
  return renderRoute(<IngredientDetailPage />, "/ingredients/:id", base);
}

describe("IngredientDetailPage", () => {
  it("muestra costo vigente, costo con merma, origen de la merma e historial", async () => {
    mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([purchase]) },
    });
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Carne de res", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("$0.0106")).toBeInTheDocument();
    expect(screen.getByText("Valor de referencia")).toBeInTheDocument();
    expect(await screen.findByText("Mercado de Abastos")).toBeInTheDocument();
  });

  it("O2/BR-05: muestra el costo por unidad antes de guardar y los platos afectados después", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([]) },
      [`POST ${base}/purchases`]: {
        status: 201,
        body: {
          purchase: { ...purchase, totalPrice: "52.00", unitCostBase: "0.0104" },
          ingredient: { ...carne, currentUnitCost: "0.0104", effectiveUnitCost: "0.0116" },
          affectedDishes: [
            { id: "d1", name: "Ropa vieja", costStatus: "COMPLETO", cost: "3.70" },
            { id: "d2", name: "Bistec encebollado", costStatus: "COMPLETO", cost: "3.90" },
          ],
          alertsTriggered: [],
        },
      },
    });
    renderPage();
    const form = await screen.findByRole("form", { name: "Registrar compra" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "5");
    await user.type(within(form).getByRole("textbox", { name: "Total pagado" }), "52");
    expect(within(form).getByText("$0.0104")).toBeInTheDocument();

    await user.click(within(form).getByRole("button", { name: "Registrar compra" }));
    expect(
      await screen.findByText("2 platos cambiaron de costo con esta compra"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ropa vieja" })).toHaveAttribute("href", "/dishes/d1");
    expect(screen.getByText("ahora cuesta $3.70")).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "POST")?.body).toMatchObject({
      quantity: "5",
      unit: "KG",
      totalPrice: "52",
    });
  });

  it("valida antes de enviar: cantidad y total mayores que 0 (BR-05)", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([]) },
    });
    renderPage();
    const form = await screen.findByRole("form", { name: "Registrar compra" });
    await user.click(within(form).getByRole("button", { name: "Registrar compra" }));
    expect(within(form).getByText("Escribe cuánto compraste (mayor que 0).")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("AC-S1-11: el 409 por ingrediente desactivado se explica y ofrece reactivar", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([]) },
      [`POST ${base}/purchases`]: apiError(
        409,
        "CONFLICT",
        "El ingrediente está desactivado: reactívalo antes de registrar compras.",
      ),
      [`PATCH ${base}`]: { body: carne },
    });
    renderPage();
    const form = await screen.findByRole("form", { name: "Registrar compra" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "1");
    await user.type(within(form).getByRole("textbox", { name: "Total pagado" }), "9.50");
    await user.click(within(form).getByRole("button", { name: "Registrar compra" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Este ingrediente está desactivado");
    await user.click(within(alert).getByRole("button", { name: "Reactivar" }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ active: true }),
    );
  });

  it("un ingrediente desactivado no muestra el formulario de compra", async () => {
    mockApi({
      [`GET ${base}`]: { body: { ...carne, active: false } },
      [`GET ${base}/purchases`]: { body: page([]) },
    });
    renderPage();
    expect(await screen.findByText("Este ingrediente está desactivado")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Registrar compra" })).not.toBeInTheDocument();
  });

  it("AC-S1-09: borrar uno en uso (409) explica por qué y ofrece desactivarlo", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([purchase]) },
      [`DELETE ${base}`]: apiError(
        409,
        "CONFLICT",
        "No se puede borrar: el ingrediente está en uso.",
      ),
      [`PATCH ${base}`]: { body: { ...carne, active: false } },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Borrar" }));
    const dialog = screen.getByRole("dialog", { name: "¿Borrar Carne de res?" });
    await user.click(within(dialog).getByRole("button", { name: "Borrar" }));

    const inUse = await screen.findByRole("dialog", { name: "No se puede borrar Carne de res" });
    expect(inUse).toHaveTextContent("Ya tiene historia");
    await user.click(within(inUse).getByRole("button", { name: "Desactivarlo" }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ active: false }),
    );
    expect(await screen.findByText("Este ingrediente está desactivado")).toBeInTheDocument();
  });

  it("AC-UX-02: el diálogo de borrar enfoca Cancelar y, si está en uso, Desactivarlo", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([]) },
      [`DELETE ${base}`]: apiError(
        409,
        "CONFLICT",
        "No se puede borrar: el ingrediente está en uso.",
      ),
    });
    renderPage();
    const trigger = await screen.findByRole("button", { name: "Borrar" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "¿Borrar Carne de res?" });
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Borrar" }));
    const inUse = await screen.findByRole("dialog", { name: "No se puede borrar Carne de res" });
    await waitFor(() =>
      expect(within(inUse).getByRole("button", { name: "Desactivarlo" })).toHaveFocus(),
    );
    await user.click(within(inUse).getByRole("button", { name: "Dejarlo como está" }));
    expect(trigger).toHaveFocus();
  });

  it("si falla «Ver compras anteriores» avisa y deja reintentar", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: (call) =>
        call.query.get("page") === "1"
          ? { body: { data: [purchase], page: 1, pageSize: 10, total: 11 } }
          : apiError(503, "UNAVAILABLE", "caída"),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Ver compras anteriores/ }));
    expect(await screen.findByText("No se pudo actualizar el historial")).toBeInTheDocument();
    expect(screen.getByText("Mercado de Abastos")).toBeInTheDocument();
  });

  it("borrar uno sin uso (204) vuelve a la lista", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: carne },
      [`GET ${base}/purchases`]: { body: page([]) },
      [`DELETE ${base}`]: { status: 204 },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Borrar" }));
    const dialog = screen.getByRole("dialog", { name: "¿Borrar Carne de res?" });
    await user.click(within(dialog).getByRole("button", { name: "Borrar" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(/^\/ingredients$/),
    );
  });

  it("un 404 muestra el error sin reintentar", async () => {
    mockApi({ [`GET ${base}`]: apiError(404, "NOT_FOUND", "No existe el ingrediente.") });
    renderPage();
    expect(await screen.findByText("No pudimos abrir este ingrediente")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });
});
