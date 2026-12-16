import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authState, mockApi } from "../../test/api-mock";
import { AlertCountProvider } from "./AlertCountContext";
import { NavCount } from "./NavCount";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

function renderCount() {
  return render(
    <MemoryRouter>
      <AlertCountProvider>
        <NavCount />
      </AlertCountProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
});

describe("WT-ALR-02: contador de alertas en la navegación", () => {
  it("muestra el número con texto para lectores de pantalla", async () => {
    mockApi({ "GET /alerts/count": { body: { active: 3 } } });
    renderCount();
    expect(await screen.findByText("3 alertas activas")).toBeInTheDocument();
  });

  it("singular con una alerta", async () => {
    mockApi({ "GET /alerts/count": { body: { active: 1 } } });
    renderCount();
    expect(await screen.findByText("1 alerta activa")).toBeInTheDocument();
  });

  it("con cero alertas no muestra nada", async () => {
    const api = mockApi({ "GET /alerts/count": { body: { active: 0 } } });
    const { container } = renderCount();
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(container.querySelector(".nav-count")).toBeNull();
  });

  it("más de 99 se escribe 99+", async () => {
    mockApi({ "GET /alerts/count": { body: { active: 150 } } });
    renderCount();
    expect(await screen.findByText("99+")).toBeInTheDocument();
  });

  it("BR-42: RRHH no consulta el contador", async () => {
    vi.mocked(useAuth).mockReturnValue(authState("RRHH"));
    const api = mockApi({ "GET /alerts/count": { body: { active: 5 } } });
    renderCount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(api.calls).toHaveLength(0);
  });

  it("un fallo del contador no rompe la pantalla", async () => {
    const api = mockApi({ "GET /alerts/count": { status: 500, body: {} } });
    const { container } = renderCount();
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(container.querySelector(".nav-count")).toBeNull();
  });
});
