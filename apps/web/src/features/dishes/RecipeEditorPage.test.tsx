import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import {
  carne,
  cebolla,
  culantro,
  dishDetail,
  ingredient,
  page,
  withoutPricing,
} from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { RecipeEditorPage } from "./RecipeEditorPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

const detail = dishDetail();
const base = `/dishes/${detail.id}`;
const arroz = ingredient({
  id: "44444444-4444-4444-8444-444444444444",
  name: "Arroz",
  category: "Granos",
  wastePct: "0.00",
  currentUnitCost: "0.0011",
  effectiveUnitCost: "0.0011",
});
const inactivo = ingredient({
  id: "55555555-5555-4555-8555-555555555555",
  name: "Ajo viejo",
  active: false,
});

function renderPage() {
  return renderRoute(<RecipeEditorPage />, "/dishes/:id/recipe", `${base}/recipe`);
}

function bar() {
  return screen.getByText("Costo estimado").closest("p") as HTMLElement;
}

describe("RecipeEditorPage", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  });

  it("sin cambios muestra el costo oficial que dio la API", async () => {
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla, arroz]) },
    });
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Receta de Ropa vieja" }),
    ).toBeInTheDocument();
    expect(within(bar()).getByText("$2.72")).toBeInTheDocument();
    expect(screen.getByText(/63\.7/)).toBeInTheDocument();
  });

  it("O1: agregar un ingrediente con el buscador actualiza el costo y el margen en vivo", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla, arroz, inactivo]) },
    });
    renderPage();
    const picker = await screen.findByRole("combobox", { name: "Agregar ingrediente" });
    await user.type(picker, "arr");
    // Solo activos y no repetidos.
    expect(screen.queryByRole("option", { name: /Ajo viejo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Carne de res/ })).not.toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");

    const qty = screen.getByRole("textbox", { name: "Cantidad de Arroz por porción, en g" });
    await waitFor(() => expect(qty).toHaveFocus());
    await user.type(qty, "150");
    // 2.64 + 0.08 (guardadas) + 150 × 0.0011 = 2.885 → 2.89
    expect(within(bar()).getByText("$2.89")).toBeInTheDocument();
    // (7.50 − 2.89) ÷ 7.50 = 61.5 %
    expect(screen.getByText(/61\.5/)).toBeInTheDocument();
  });

  it("guarda con PUT la receta completa en unidad base y vuelve al plato", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla, arroz]) },
      [`PUT ${base}/recipe`]: { body: detail },
    });
    renderPage();
    const carneQty = await screen.findByRole("textbox", {
      name: "Cantidad de Carne de res por porción, en g",
    });
    await user.clear(carneQty);
    await user.type(carneQty, "300");
    await user.click(screen.getByRole("button", { name: "Quitar Cebolla de la receta" }));
    await user.click(screen.getByRole("button", { name: "Guardar receta" }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(base));
    expect(api.calls.find((c) => c.method === "PUT")?.body).toEqual({
      lines: [{ ingredientId: carne.id, quantity: "300", unit: "G" }],
    });
  });

  it("BR-12: no envía cantidades vacías o en cero", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla]) },
    });
    renderPage();
    const qty = await screen.findByRole("textbox", {
      name: "Cantidad de Cebolla por porción, en g",
    });
    await user.clear(qty);
    await user.type(qty, "0");
    await user.click(screen.getByRole("button", { name: "Guardar receta" }));
    expect(screen.getByText("Escribe una cantidad mayor que 0.")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("BR-08: un ingrediente sin precio deja el costo incompleto y ofrece registrarlo", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla, culantro]) },
    });
    renderPage();
    await user.type(await screen.findByRole("combobox", { name: "Agregar ingrediente" }), "cul");
    await user.keyboard("{Enter}");
    expect(within(bar()).getByText("Incompleto")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Registrar precio" })).toHaveAttribute(
      "href",
      `/ingredients/${culantro.id}`,
    );
  });

  it("BR-45: el 409 por ingrediente desactivado se explica", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla]) },
      [`PUT ${base}/recipe`]: apiError(
        409,
        "CONFLICT",
        "La receta usa ingredientes desactivados: Cebolla.",
      ),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Guardar receta" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("La receta usa ingredientes desactivados: Cebolla.");
    expect(alert).toHaveTextContent("reactívalos");
  });

  it("BR-45: un 409 que señala la línea la marca, sin mostrar la cita de la regla", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla]) },
      [`PUT ${base}/recipe`]: apiError(
        409,
        "CONFLICT",
        "La receta usa ingredientes desactivados (BR-45).",
        [{ path: "lines.1.ingredientId", message: "Cebolla está desactivado (BR-45)." }],
      ),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Guardar receta" }));
    expect(await screen.findByText("Cebolla está desactivado.")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Cantidad de Cebolla por porción, en g" }),
    ).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/BR-45/)).not.toBeInTheDocument();
  });

  it("un 400 de la API se muestra junto a la línea que lo causó", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${base}`]: { body: detail },
      "GET /ingredients": { body: page([carne, cebolla]) },
      [`PUT ${base}/recipe`]: apiError(400, "VALIDATION_ERROR", "Hay datos inválidos.", [
        { path: "lines.1.unit", message: "Debe ser la unidad base del ingrediente." },
      ]),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Guardar receta" }));
    expect(await screen.findByText("Debe ser la unidad base del ingrediente.")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Cantidad de Cebolla por porción, en g" }),
    ).toHaveAttribute("aria-invalid", "true");
  });

  it("INVENTARIO arma la receta sin ver precio ni margen (BR-42)", async () => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
    mockApi({
      [`GET ${base}`]: { body: withoutPricing(detail) },
      "GET /ingredients": { body: page([carne, cebolla]) },
    });
    renderPage();
    expect(await screen.findByText("Costo estimado")).toBeInTheDocument();
    expect(screen.queryByText(/Te deja/)).not.toBeInTheDocument();
    expect(screen.queryByText(/margen/i)).not.toBeInTheDocument();
  });
});
