import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { OrderDetailPage } from "./OrderDetailPage";
import { cooking, invoice, line, order } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
});

function renderPage() {
  return renderRoute(<OrderDetailPage />, "/orders/:number", "/orders/1043");
}

const sancocho = line({ id: "l-sancocho", name: "Sancocho", portions: 1 });

describe("WT-ORD-02: detalle de la orden", () => {
  it("BR-21a: cancela una línea tomada sin pedir confirmación", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /orders/1043": { body: order({ lines: [line(), sancocho] }) },
      "POST /orders/1043/lines/l-sancocho/cancel": {
        body: order({ lines: [line(), { ...sancocho, status: "CANCELADA" }] }),
      },
    });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Cancelar Sancocho" }));
    const row = (await screen.findByText("Cancelada")).closest("tr");
    expect(row).toHaveClass("row--inactive");
    expect(api.calls.some((c) => c.path === "/orders/1043/lines/l-sancocho/cancel")).toBe(true);
  });

  it("BR-21: pasa a cocina tras confirmar y muestra el precio congelado", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /orders/1043": { body: order() },
      "POST /orders/1043/send-to-kitchen": {
        body: {
          ...order({ lines: [cooking()] }),
          alertsTriggered: [{ type: "STOCK_BAJO", targetName: "Cebolla" }],
        },
      },
    });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Pasar a cocina (1)" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Se descuentan del inventario");
    await user.click(within(dialog).getByRole("button", { name: "Pasar a cocina" }));

    expect(await screen.findByText("En cocina", { selector: ".badge *, .badge" })).toBeVisible();
    expect(screen.getAllByText("$15.00").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Facturar" })).toBeInTheDocument();
    // BR-23: las alertas de stock que activó el paso a cocina se avisan.
    expect(screen.getByText("Cebolla quedó bajo el mínimo.")).toBeVisible();
  });

  it("BR-21b: si no alcanza dice cuánto falta y ofrece registrar la compra", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /orders/1043": { body: order() },
      "POST /orders/1043/send-to-kitchen": apiError(422, "BUSINESS_RULE", "Sin stock (BR-21b).", [
        {
          rule: "BR-21b",
          ingredient: "Cebolla",
          ingredientId: "i-cebolla",
          required: "1040.000",
          available: "1000.000",
          unit: "G",
          message: "Sin stock",
        },
      ]),
    });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Pasar a cocina (1)" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Pasar a cocina" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Cebolla: faltan 40 g (hay 1,000 g)");
    expect(within(alert).getByRole("link", { name: "Registrar compra" })).toHaveAttribute(
      "href",
      "/ingredients/i-cebolla",
    );
  });

  it("BR-34: no ofrece facturar con platos tomados y factura cuando todo está en cocina", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /orders/1043": { body: order({ lines: [cooking(), sancocho] }) },
    });
    const { unmount } = renderPage();
    expect(await screen.findByText(/Para facturar, primero decide/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Facturar" })).not.toBeInTheDocument();
    unmount();

    mockApi({
      "GET /orders/1043": { body: order({ lines: [cooking()] }) },
      "POST /orders/1043/invoice": { status: 201, body: invoice() },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Facturar" }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/invoices/877");
  });

  it("BR-42: INVENTARIO ve el costo, no el precio; no cancela ni factura; marca pérdida con motivo", async () => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
    const user = userEvent.setup();
    const { unitPrice: _hidden, ...withoutPrice } = cooking();
    const api = mockApi({
      "GET /orders/1043": { body: order({ lines: [withoutPrice, sancocho] }) },
      "POST /orders/1043/lines/l-ropa/loss": {
        body: order({
          lines: [
            { ...withoutPrice, status: "PERDIDA", lossReason: "OTRO", lossNote: "Se cayó" },
            sancocho,
          ],
        }),
      },
    });
    renderPage();

    expect(await screen.findByRole("columnheader", { name: "Costo" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Importe" })).not.toBeInTheDocument();
    expect(screen.getByText("$5.42")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancelar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Facturar" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Marcar pérdida de Ropa vieja" }));
    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("¿Qué pasó?"), "OTRO");
    await user.click(within(dialog).getByRole("button", { name: "Marcar pérdida" }));
    expect(within(dialog).getByText(/la nota es obligatoria/)).toBeVisible();

    await user.type(within(dialog).getByLabelText("Nota"), "Se cayó");
    await user.click(within(dialog).getByRole("button", { name: "Marcar pérdida" }));

    expect(await screen.findByText("Otro motivo: Se cayó")).toBeVisible();
    const post = api.calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({ reason: "OTRO", note: "Se cayó" });
  });
});
