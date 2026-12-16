import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { InvoiceDetailPage } from "./InvoiceDetailPage";
import { InvoicesPage } from "./InvoicesPage";
import { invoice, paged } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
});

function renderDetail() {
  return renderRoute(<InvoiceDetailPage />, "/invoices/:number", "/invoices/877");
}

describe("WT-FAC-01: factura simulada", () => {
  it("BR-34: sin alcohol muestra el impuesto exento y la leyenda", async () => {
    mockApi({ "GET /invoices/877": { body: invoice() } });
    renderDetail();

    const sheet = await screen.findByRole("article", { name: "Factura 877" });
    expect(sheet).toHaveTextContent("Documento simulado, sin valor fiscal");
    expect(within(sheet).getByText("Impuesto: exento (el local no vende alcohol)")).toBeVisible();
    expect(within(sheet).getAllByText("$15.00").length).toBeGreaterThan(0);
  });

  it("BR-34: con alcohol desglosa la tasa aplicada", async () => {
    mockApi({
      "GET /invoices/877": {
        body: invoice({ taxExempt: false, taxRatePct: "7.00", taxAmount: "1.05", total: "16.05" }),
      },
    });
    renderDetail();

    const sheet = await screen.findByRole("article", { name: "Factura 877" });
    expect(within(sheet).getByText("Impuesto (7 %)")).toBeVisible();
    expect(within(sheet).getByText("$1.05")).toBeVisible();
    expect(within(sheet).getByText("$16.05")).toBeVisible();
  });

  it("BR-37: anula con motivo obligatorio y la marca anulada", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /invoices/877": { body: invoice() },
      "POST /invoices/877/void": {
        body: invoice({
          status: "ANULADA",
          voidReason: "Mesa equivocada",
          voidedAt: "2026-12-10T19:00:00.000Z",
        }),
      },
    });
    renderDetail();

    await user.click(await screen.findByRole("button", { name: "Anular" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("el inventario no vuelve");
    await user.click(within(dialog).getByRole("button", { name: "Anular factura" }));
    expect(within(dialog).getByText(/Escribe por qué se anula/)).toBeVisible();

    await user.type(within(dialog).getByLabelText("Motivo"), "Mesa equivocada");
    await user.click(within(dialog).getByRole("button", { name: "Anular factura" }));

    expect(await screen.findByText("Factura anulada: no cuenta como venta")).toBeVisible();
    expect(screen.getByText("Motivo: Mesa equivocada")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      reason: "Mesa equivocada",
    });
  });

  it("la lista resume lo emitido y deja fuera las anuladas", async () => {
    mockApi({
      "GET /invoices": {
        body: paged([
          invoice({ number: 878, total: "20.00" }),
          invoice({ status: "ANULADA", voidReason: "Error" }),
        ]),
      },
    });
    renderRoute(<InvoicesPage />, "/invoices", "/invoices");

    expect(
      await screen.findByText("1 emitida por $20.00 · 1 anulada (no cuenta como venta)."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "#878" })).toHaveAttribute("href", "/invoices/878");
  });
});
