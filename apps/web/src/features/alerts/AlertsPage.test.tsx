import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { AlertCountProvider } from "./AlertCountContext";
import { AlertsPage } from "./AlertsPage";
import { alertDto, alertPage, marginAlert } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

function renderPage() {
  return renderRoute(
    <AlertCountProvider>
      <AlertsPage />
    </AlertCountProvider>,
    "/alerts",
    "/alerts",
  );
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
});

describe("WT-ALR-01: centro de alertas", () => {
  it("BR-22 BR-23: lista las activas con enlace al plato o al ingrediente y el estado del correo", async () => {
    mockApi({
      "GET /alerts": { body: alertPage([marginAlert(), alertDto({ emailSent: false })]) },
      "GET /alerts/count": { body: { active: 2 } },
    });
    renderPage();

    expect(await screen.findByText("2 alertas activas que piden acción.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Corvina frita" })).toHaveAttribute(
      "href",
      "/dishes/d-corvina",
    );
    expect(screen.getByRole("link", { name: "Camarón" })).toHaveAttribute(
      "href",
      "/ingredients/i-camaron",
    );
    expect(screen.getByText("Ajustar el precio")).toBeInTheDocument();
    expect(screen.getByText("Registrar una compra")).toBeInTheDocument();
    expect(screen.getByText("Enviado")).toBeInTheDocument();
    expect(screen.getByText("No se envió")).toBeInTheDocument();
  });

  it("pide por defecto solo las activas y filtra por estado y tipo", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /alerts": { body: alertPage([alertDto()]) },
      "GET /alerts/count": { body: { active: 1 } },
    });
    renderPage();
    await screen.findByRole("link", { name: "Camarón" });
    expect(api.calls.find((c) => c.path === "/alerts")?.query.get("status")).toBe("ACTIVA");

    await user.click(screen.getByRole("button", { name: "Resueltas" }));
    await user.click(screen.getByRole("button", { name: "Stock" }));
    const last = api.calls.filter((c) => c.path === "/alerts").at(-1);
    expect(last?.query.get("status")).toBe("RESUELTA");
    expect(last?.query.get("type")).toBe("STOCK_BAJO");
  });

  it("una alerta resuelta muestra cuándo se resolvió y no ofrece acción", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /alerts": (call) => ({
        body: alertPage(
          call.query.get("status") === "RESUELTA"
            ? [alertDto({ status: "RESUELTA", resolvedAt: "2026-12-11T15:00:00.000Z" })]
            : [],
        ),
      }),
      "GET /alerts/count": { body: { active: 0 } },
    });
    renderPage();
    expect(await screen.findByText("Sin alertas activas")).toBeInTheDocument();
    expect(screen.getByText("Todo en orden: no hay alertas activas.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resueltas" }));
    const row = (await screen.findByRole("link", { name: "Camarón" })).closest("tr");
    expect(within(row as HTMLElement).getByText("Resuelta")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(/Resuelta 11 dic/)).toBeInTheDocument();
    expect(screen.queryByText("Registrar una compra")).not.toBeInTheDocument();
  });

  it("BR-42: INVENTARIO no ve el filtro de margen ni la columna de correo", async () => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
    mockApi({
      "GET /alerts": { body: alertPage([alertDto()]) },
      "GET /alerts/count": { body: { active: 1 } },
    });
    renderPage();
    await screen.findByRole("link", { name: "Camarón" });
    expect(screen.queryByRole("button", { name: "Margen" })).not.toBeInTheDocument();
    expect(screen.queryByText("Correo")).not.toBeInTheDocument();
  });

  it("carga más alertas con «Ver alertas anteriores»", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /alerts": (call) =>
        call.query.get("page") === "2"
          ? { body: alertPage([marginAlert()], 2, 2) }
          : { body: alertPage([alertDto()], 1, 2) },
      "GET /alerts/count": { body: { active: 2 } },
    });
    renderPage();
    await screen.findByRole("link", { name: "Camarón" });
    await user.click(screen.getByRole("button", { name: "Ver alertas anteriores (1)" }));
    expect(await screen.findByRole("link", { name: "Corvina frita" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Camarón" })).toBeInTheDocument();
  });

  it("muestra el error con reintentar si falla la carga", async () => {
    mockApi({
      "GET /alerts": apiError(500, "INTERNAL", "Error inesperado."),
      "GET /alerts/count": { body: { active: 0 } },
    });
    renderPage();
    expect(await screen.findByText("No pudimos cargar las alertas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });
});
