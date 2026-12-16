import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { KitchenPage } from "./KitchenPage";
import { cooking, line, order, paged } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
});

function renderPage() {
  return renderRoute(<KitchenPage />, "/kitchen", "/kitchen");
}

describe("WT-ORD-03: vista de cocina", () => {
  it("muestra lo pendiente por orden de llegada, con estado en texto y la acción que toca", async () => {
    const api = mockApi({
      "GET /orders": {
        body: paged([
          order({ number: 1044, tableLabel: "Barra", openedAt: "2026-12-10T18:20:00.000Z" }),
          order({
            number: 1043,
            lines: [cooking(), line({ id: "l-x", name: "Sancocho", status: "CANCELADA" })],
          }),
          order({ number: 1040, lines: [line({ status: "CANCELADA" })] }),
        ]),
      },
    });
    renderPage();

    const board = await screen.findByRole("list", { name: "Órdenes en cocina" });
    const tickets = within(board).getAllByRole("heading", { level: 2 });
    expect(tickets.map((t) => t.textContent)).toEqual(["#1043 · Mesa 4", "#1044 · Barra"]);
    expect(screen.getByText("1 por pasar a cocina · 1 en preparación.")).toBeVisible();
    expect(screen.queryByText("Sancocho")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pasar a cocina la orden #1044" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Marcar pérdida de Ropa vieja (orden #1043)" }),
    ).toBeInTheDocument();
    expect(api.calls[0]?.query.get("status")).toBe("ABIERTA");
  });

  it("sin pendientes muestra el estado vacío", async () => {
    mockApi({ "GET /orders": { body: paged([]) } });
    renderPage();
    expect(await screen.findByText("Nada pendiente en cocina")).toBeVisible();
  });
});
