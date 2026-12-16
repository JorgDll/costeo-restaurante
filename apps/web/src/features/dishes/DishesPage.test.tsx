import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { bistec, dish, dishDetail, page, sancocho, withoutPricing } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { DishesPage } from "./DishesPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

function renderPage() {
  return renderRoute(<DishesPage />, "/dishes", "/dishes");
}

describe("DishesPage como ADMIN", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  });

  it("AC-S1-10: pide el orden por margen y resalta los platos bajo el mínimo", async () => {
    const api = mockApi({ "GET /dishes": { body: page([bistec, dish(), sancocho]) } });
    renderPage();

    const bistecRow = (await screen.findByRole("link", { name: "Bistec encebollado" })).closest(
      "tr",
    );
    expect(api.calls[0]?.query.get("sort")).toBe("margin:asc");
    expect(bistecRow).toHaveClass("row--alert");
    expect(within(bistecRow as HTMLElement).getByText("Bajo el mínimo")).toBeInTheDocument();
    expect(within(bistecRow as HTMLElement).getByText("$4.25")).toBeInTheDocument();
    expect(
      screen.getByText("3 platos · 1 bajo tu margen mínimo de 30 % · 1 con costo incompleto"),
    ).toBeInTheDocument();
  });

  it("BR-08: un plato INCOMPLETO dice qué ingrediente falta y no muestra un costo inventado", async () => {
    mockApi({ "GET /dishes": { body: page([sancocho]) } });
    renderPage();
    const row = (await screen.findByRole("link", { name: "Sancocho" })).closest(
      "tr",
    ) as HTMLElement;
    expect(row).toHaveClass("row--warn");
    expect(within(row).getByText("Falta el precio de Culantro")).toBeInTheDocument();
    expect(within(row).getByText("Costo incompleto")).toBeInTheDocument();
    expect(within(row).queryByText("$0.00")).not.toBeInTheDocument();
  });

  it("cambia el orden y vuelve a pedir la lista", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /dishes": { body: page([dish()]) } });
    renderPage();
    await screen.findByRole("link", { name: "Ropa vieja" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Ordenar" }), "name:asc");
    await waitFor(() => expect(api.calls.at(-1)?.query.get("sort")).toBe("name:asc"));
  });

  it("crea un plato y lleva directo a armar su receta (O1)", async () => {
    const user = userEvent.setup();
    const created = dishDetail({ id: "nuevo", name: "Carimañolas", active: false, lines: [] });
    const api = mockApi({
      "GET /dishes": { body: page([]) },
      "POST /dishes": { status: 201, body: created },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo plato" }));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Carimañolas");
    await user.type(screen.getByRole("textbox", { name: "Categoría" }), "Entradas");
    await user.type(screen.getByRole("textbox", { name: "Precio de venta, sin impuesto" }), "3");
    await user.click(screen.getByRole("button", { name: "Crear y armar receta" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/dishes/nuevo/recipe"),
    );
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      name: "Carimañolas",
      category: "Entradas",
      salePrice: "3",
    });
  });

  it("BR-16: no deja crear un plato con precio 0", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /dishes": { body: page([]) } });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo plato" }));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Agua");
    await user.type(screen.getByRole("textbox", { name: "Categoría" }), "Bebidas");
    await user.type(screen.getByRole("textbox", { name: "Precio de venta, sin impuesto" }), "0");
    await user.click(screen.getByRole("button", { name: "Crear y armar receta" }));
    expect(screen.getByText("Escribe el precio de venta (mayor que 0).")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });
});

describe("DishesPage: recargas y paginación", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  });

  it("si falla un cambio de orden avisa sobre la tabla vieja y deja reintentar", async () => {
    const user = userEvent.setup();
    let fail = false;
    const api = mockApi({
      "GET /dishes": () =>
        fail ? apiError(503, "UNAVAILABLE", "caída") : { body: page([dish()]) },
    });
    renderPage();
    await screen.findByRole("link", { name: "Ropa vieja" });

    fail = true;
    await user.selectOptions(screen.getByRole("combobox", { name: "Ordenar" }), "name:asc");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se pudo actualizar la lista de platos");
    expect(screen.getByRole("link", { name: "Ropa vieja" })).toBeInTheDocument();

    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(api.calls.at(-1)?.query.get("sort")).toBe("name:asc");
  });

  it("pide todas las páginas: con más de 100 platos no trunca la lista", async () => {
    const many = Array.from({ length: 101 }, (_, i) =>
      dish({ id: `d${i}`, name: `Plato ${String(i).padStart(3, "0")}` }),
    );
    const api = mockApi({
      "GET /dishes": (call) => {
        const n = Number(call.query.get("page"));
        const data = n === 1 ? many.slice(0, 100) : many.slice(100);
        return { body: { data, page: n, pageSize: 100, total: many.length } };
      },
    });
    renderPage();
    expect(await screen.findByRole("link", { name: "Plato 100" })).toBeInTheDocument();
    expect(api.calls.map((c) => c.query.get("page"))).toEqual(["1", "2"]);
  });
});

describe("DishesPage como INVENTARIO (BR-42, AC-AUTH-04)", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
  });

  it("muestra el costo sin columnas de precio, ganancia ni margen, y sin crear platos", async () => {
    const api = mockApi({
      "GET /dishes": { body: page([withoutPricing(dish()), withoutPricing(sancocho)]) },
    });
    renderPage();
    const row = (await screen.findByRole("link", { name: "Ropa vieja" })).closest(
      "tr",
    ) as HTMLElement;
    expect(within(row).getByText("$3.42")).toBeInTheDocument();
    expect(within(row).getByText("Completo")).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Lo vendes a" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Te deja" })).not.toBeInTheDocument();
    expect(screen.queryByText(/margen/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo plato" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Ordenar" })).not.toBeInTheDocument();
    expect(api.calls[0]?.query.get("sort")).toBe("name:asc");
  });
});
