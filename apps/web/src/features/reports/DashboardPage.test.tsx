import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { DashboardPage } from "./DashboardPage";
import { dashboard } from "./fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
// Chart.js necesita un canvas real: aquí se prueban los datos que recibe, no su dibujo.
vi.mock("react-chartjs-2", () => ({
  Doughnut: (props: { "aria-label": string }) => (
    <div role="img" aria-label={props["aria-label"]} />
  ),
  Bar: (props: { "aria-label": string }) => <div role="img" aria-label={props["aria-label"]} />,
}));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

const renderPage = () => renderRoute(<DashboardPage />, "/dashboard", "/dashboard");

describe("DashboardPage", () => {
  it("O3 BR-31: muestra las cifras del mes y el costo operativo desglosado", async () => {
    const api = mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();

    const cards = await screen.findByRole("region", { name: "Cifras del mes" });
    expect(api.calls[0]?.query.get("month")).toBe("2026-12");
    expect(within(cards).getByText("$20.00")).toBeInTheDocument();
    expect(within(cards).getByText("$1,207.19")).toBeInTheDocument();
    expect(within(cards).getByText("-$1,187.19")).toBeInTheDocument();

    const cost = screen.getByRole("region", { name: /Costo operativo de diciembre de 2026/ });
    expect(within(cost).getByText("$5.54")).toBeInTheDocument();
    expect(within(cost).getByText("$1,051.65")).toBeInTheDocument();
    expect(within(cost).getByText("$150.00")).toBeInTheDocument();
    expect(within(cost).getByText(/16\.85 %/)).toBeInTheDocument();
    // La gráfica tiene texto alternativo con las mismas cifras.
    expect(within(cost).getByRole("img")).toHaveAccessibleName(
      /\$1,207\.19.*\$5\.54.*\$1,051\.65.*\$150\.00/,
    );
    expect(within(cost).getByText(/compras del mes \$48\.70/)).toBeInTheDocument();
  });

  it("refs #16: el mes en curso se rotula a la fecha, sin tono negativo ni la palabra pérdida", async () => {
    mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();
    const cards = await screen.findByRole("region", { name: "Cifras del mes" });
    expect(within(cards).getByText("Resultado a la fecha")).toBeInTheDocument();
    expect(within(cards).getByText(/costo del mes completo/)).toBeInTheDocument();
    expect(cards.querySelector(".metric-card__change--negative")).toBeNull();
    expect(
      screen.getByText(/la planilla fija y los gastos\s+fijos cuentan el mes completo/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/pérdida de/i)).not.toBeInTheDocument();
  });

  it("un mes cerrado se rotula resultado del mes", async () => {
    mockApi({ "GET /reports/dashboard": { body: { ...dashboard, month: "2026-11" } } });
    renderPage();
    await screen.findByRole("region", { name: "Cifras del mes" });
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(await screen.findByText("Resultado del mes")).toBeInTheDocument();
  });

  it("BR-39: lista los más y los menos rentables con su ganancia", async () => {
    mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();
    const most = await screen.findByRole("table", { name: "Más rentables" });
    expect(within(most).getByText("Ropa vieja")).toBeInTheDocument();
    expect(within(most).getByText("$9.58")).toBeInTheDocument();
    const least = screen.getByRole("table", { name: "Menos rentables" });
    expect(within(least).getByText("Sancocho")).toBeInTheDocument();
    expect(within(least).getByText("97.6 %")).toBeInTheDocument();
  });

  it("BR-38b: las pérdidas se muestran aparte, por motivo y por plato", async () => {
    mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();
    const reasons = await screen.findByRole("table", { name: "Pérdidas por motivo" });
    expect(within(reasons).getByText("Factura anulada")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Pérdidas por plato" })).toBeInTheDocument();
  });

  it("avisa las alertas activas con enlace para actuar", async () => {
    mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();
    expect(await screen.findByText("1 alerta activa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Camarón" })).toHaveAttribute(
      "href",
      "/ingredients/i1",
    );
  });

  it("mes sin ventas: estado vacío en lugar de la gráfica", async () => {
    mockApi({
      "GET /reports/dashboard": {
        body: {
          ...dashboard,
          sales: {
            ...dashboard.sales,
            invoices: 0,
            portions: 0,
            revenue: "0.00",
            cost: "0.00",
            profit: "0.00",
            marginPct: null,
          },
          mostProfitable: [],
          leastProfitable: [],
          alerts: { active: 0, items: [] },
          losses: { portions: 0, total: "0.00", byReason: [], byDish: [] },
        },
      },
    });
    renderPage();
    expect(await screen.findByText("Sin ventas este mes")).toBeInTheDocument();
    expect(screen.getByText("Sin pérdidas este mes.")).toBeInTheDocument();
    expect(screen.queryByText(/alerta/)).not.toBeInTheDocument();
  });

  it("cambiar de mes pide el mes elegido y conserva lo anterior mientras llega", async () => {
    const api = mockApi({ "GET /reports/dashboard": { body: dashboard } });
    renderPage();
    await screen.findByRole("region", { name: "Cifras del mes" });
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole("button", { name: "Mes anterior" }));
    await waitFor(() => expect(api.calls.at(-1)?.query.get("month")).toBe("2026-11"));
  });

  it("si falla la carga ofrece reintentar", async () => {
    mockApi({ "GET /reports/dashboard": apiError(500, "INTERNAL", "Falló") });
    renderPage();
    expect(await screen.findByText("No pudimos cargar el dashboard")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
  });

  it("BR-40: los botones descargan el Excel y el PDF del mes", async () => {
    const api = mockApi({
      "GET /reports/dashboard": { body: dashboard },
      "GET /reports/profitability/export": { body: {} },
      "GET /reports/operating-cost/export": { body: {} },
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderPage();
    await screen.findByRole("region", { name: "Cifras del mes" });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: "Descargar la rentabilidad en Excel" }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.path === "/reports/profitability/export")).toBe(true),
    );
    const call = api.calls.find((c) => c.path === "/reports/profitability/export");
    expect(call?.query.get("format")).toBe("xlsx");
    expect(call?.query.get("from")).toBe("2026-12-01");
    expect(call?.query.get("to")).toBe("2026-12-31");
    await user.click(screen.getByRole("button", { name: "Descargar el costo operativo en PDF" }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.path === "/reports/operating-cost/export")).toBe(true),
    );
  });
});
