import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { InventoryPage } from "./InventoryPage";
import { inventoryItem, inventoryList } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
});

const carne = inventoryItem({ ingredientId: "i-carne", name: "Carne de res" });
const cebolla = inventoryItem({
  ingredientId: "i-cebolla",
  name: "Cebolla",
  category: "Verduras",
  stock: "800.000",
  minStock: "1000.000",
  status: "BAJO",
});
const culantro = inventoryItem({
  ingredientId: "i-culantro",
  name: "Culantro",
  category: "Verduras",
  stock: "0.000",
  minStock: "100.000",
  status: "SIN_STOCK",
});
const limon = inventoryItem({ ingredientId: "i-limon", name: "Limón", category: "Frutas" });

function renderPage() {
  return renderRoute(<InventoryPage />, "/inventory", "/inventory");
}

describe("WT-INV-02: pantalla Inventario", () => {
  it("BR-23: muestra stock, mínimo y estado, resalta bajo y sin stock, y resume arriba", async () => {
    mockApi({ "GET /inventory": { body: inventoryList([carne, cebolla, culantro, limon]) } });
    renderPage();

    expect(
      await screen.findByText("4 ingredientes · 1 sin stock · 1 con stock bajo"),
    ).toBeInTheDocument();

    const cebollaRow = screen.getByRole("link", { name: "Cebolla" }).closest("tr");
    expect(cebollaRow).toHaveClass("row--stock-low");
    expect(within(cebollaRow as HTMLElement).getByText("800 g")).toBeInTheDocument();
    expect(within(cebollaRow as HTMLElement).getByText("1,000 g")).toBeInTheDocument();
    expect(within(cebollaRow as HTMLElement).getByText("Stock bajo")).toBeInTheDocument();

    const culantroRow = screen.getByRole("link", { name: "Culantro" }).closest("tr");
    expect(culantroRow).toHaveClass("row--stock-empty");
    expect(within(culantroRow as HTMLElement).getByText("Sin stock")).toBeInTheDocument();

    const carneRow = screen.getByRole("link", { name: "Carne de res" }).closest("tr");
    expect(carneRow).not.toHaveClass("row--stock-low");
    expect(within(carneRow as HTMLElement).getByText("Suficiente")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cebolla" })).toHaveAttribute(
      "href",
      "/inventory/i-cebolla",
    );
  });

  it("filtra por estado pidiéndolo a la API y conserva los conteos", async () => {
    const user = userEvent.setup();
    const all = [carne, cebolla, culantro];
    const api = mockApi({
      "GET /inventory": (call) => {
        const status = call.query.get("status");
        return {
          body: inventoryList(
            all.filter((i) => status === null || i.status === status),
            all,
          ),
        };
      },
    });
    renderPage();
    await screen.findByRole("link", { name: "Carne de res" });

    const chips = screen.getByRole("group", { name: "Mostrar" });
    expect(within(chips).getByRole("button", { name: /Sin stock/ })).toHaveTextContent("1");
    await user.click(within(chips).getByRole("button", { name: /Stock bajo/ }));

    expect(await screen.findByRole("link", { name: "Cebolla" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Carne de res" })).not.toBeInTheDocument();
    expect(api.calls.at(-1)?.query.get("status")).toBe("BAJO");
    expect(within(chips).getByRole("button", { name: /Stock bajo/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // El contador de "Suficiente" no desaparece al filtrar.
    expect(within(chips).getByRole("button", { name: /Suficiente/ })).toHaveTextContent("1");
  });

  it("busca sin tildes ni mayúsculas", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /inventory": { body: inventoryList([carne, limon]) } });
    renderPage();
    await screen.findByRole("link", { name: "Limón" });
    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "LIMON");
    expect(screen.getByRole("link", { name: "Limón" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Carne de res" })).not.toBeInTheDocument();
  });

  it("sin ingredientes explica cómo nace el stock", async () => {
    mockApi({ "GET /inventory": { body: inventoryList([]) } });
    renderPage();
    expect(await screen.findByText("Aún no hay ingredientes con inventario")).toBeInTheDocument();
  });

  it("si falla la carga ofrece reintentar", async () => {
    mockApi({ "GET /inventory": apiError(500, "INTERNAL", "Error inesperado.") });
    renderPage();
    expect(await screen.findByText("No pudimos cargar el inventario")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
  });

  it("si falla el cambio de filtro conserva la tabla y los conteos y avisa que está desactualizada (refs #11)", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /inventory": (call) =>
        call.query.get("status") === "BAJO"
          ? apiError(500, "INTERNAL", "Error inesperado.")
          : { body: inventoryList([carne, cebolla]) },
    });
    renderPage();
    await screen.findByRole("link", { name: "Carne de res" });
    await user.click(screen.getByRole("button", { name: /Stock bajo/ }));

    expect(await screen.findByText("No se pudo actualizar el inventario")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Carne de res" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Suficiente/ })).toHaveTextContent("1");
  });
});
