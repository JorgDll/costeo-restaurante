import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { payroll } from "./fixtures";
import { PayrollPage } from "./PayrollPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("RRHH"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

function renderPage() {
  return renderRoute(<PayrollPage />, "/payroll", "/payroll");
}

describe("PayrollPage", () => {
  it("AC-S3-02: la cuenta suma planilla y cada carga hasta el total", async () => {
    const api = mockApi({ "GET /payroll": { body: payroll } });
    renderPage();

    const ledger = await screen.findByRole("region", { name: "Cuenta de la planilla" });
    expect(api.calls[0]?.query.get("month")).toBe("2026-12");
    expect(within(ledger).getByText("$1,160.00")).toBeInTheDocument();
    expect(within(ledger).getByText("$153.70")).toBeInTheDocument();
    expect(within(ledger).getByText("13.25 %")).toBeInTheDocument();
    expect(within(ledger).getByText("$17.40")).toBeInTheDocument();
    expect(within(ledger).getByText("$24.36")).toBeInTheDocument();
    expect(within(ledger).getByText("$1,355.46")).toBeInTheDocument();
    expect(within(ledger).getByText(/16\.85 %/)).toBeInTheDocument();
    expect(
      screen.getByText("2 personas en diciembre de 2026, con sus cargas patronales."),
    ).toBeInTheDocument();
    // El redondeo por línea se avisa y la tabla no está ocupada.
    expect(within(ledger).getByText(/un centavo más o menos/)).toBeInTheDocument();
    expect(ledger.closest(".payroll-body")).toHaveAttribute("aria-busy", "false");
  });

  it("BR-28: cada empleado muestra cómo se calculó su costo", async () => {
    mockApi({ "GET /payroll": { body: payroll } });
    renderPage();

    const table = await screen.findByRole("table", {
      name: /Costo de personal en diciembre de 2026/,
    });
    const fijo = within(table)
      .getByRole("link", { name: "Marcela Ortega (demo)" })
      .closest("tr") as HTMLElement;
    expect(within(fijo).getByText("$900.00 × 31 de 31 días")).toBeInTheDocument();
    const hora = within(table)
      .getByRole("link", { name: "Andrés Quintero (demo)" })
      .closest("tr") as HTMLElement;
    expect(within(hora).getByText("80 h × $3.25")).toBeInTheDocument();
    expect(within(hora).getByText("$260.00")).toBeInTheDocument();
  });

  it("cambia de mes y pide la planilla de ese mes", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /payroll": (call) => ({
        body: { ...payroll, month: call.query.get("month") ?? payroll.month },
      }),
    });
    renderPage();
    await screen.findByRole("region", { name: "Cuenta de la planilla" });

    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    await waitFor(() => expect(api.calls.at(-1)?.query.get("month")).toBe("2026-11"));
    expect(
      await screen.findByText("2 personas en noviembre de 2026, con sus cargas patronales."),
    ).toBeInTheDocument();
    // No se puede planillar un mes que aún no llega.
    expect(screen.getByRole("button", { name: "Mes siguiente" })).toBeEnabled();
  });

  it("muestra el estado vacío de un mes sin planilla", async () => {
    mockApi({
      "GET /payroll": {
        body: { ...payroll, employees: [], subtotal: "0.00", total: "0.00" },
      },
    });
    renderPage();
    expect(await screen.findByText("Sin planilla en diciembre de 2026")).toBeInTheDocument();
  });

  it("muestra el error con reintentar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /payroll": apiError(500, "INTERNAL", "boom") });
    renderPage();
    expect(await screen.findByText("No pudimos calcular la planilla")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(api.calls).toHaveLength(2));
  });
});
