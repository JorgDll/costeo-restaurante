import type { UserDto } from "@costeo/shared";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ProtectedRoute, RequireModule } from "./ProtectedRoute";

/**
 * Pruebas para ProtectedRoute y RequireModule.
 *
 * - ProtectedRoute: redirige a /login si no hay sesión.
 * - RequireModule: redirige a la primera ruta legible del rol si
 *   el usuario no tiene `read` en el módulo (BR-42).
 */

const adminUser: UserDto = {
  id: "user-1",
  email: "admin@demo.local",
  fullName: "Administrador Demo",
  role: "ADMIN",
  active: true,
  createdAt: "2026-12-15T17:00:00.000Z",
};

const inventarioUser: UserDto = {
  ...adminUser,
  role: "INVENTARIO",
};

const rrhhUser: UserDto = {
  ...adminUser,
  role: "RRHH",
};

// Mock de useAuth para controlar el estado de sesión
vi.mock("../lib/auth", () => ({
  useAuth: vi.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { useAuth } = await import("../lib/auth");
const mockUseAuth = vi.mocked(useAuth);

function baseAuthState(overrides: Record<string, unknown> = {}) {
  return {
    user: null as UserDto | null,
    loading: false,
    error: null as string | null,
    setUser: vi.fn(),
    refresh: vi.fn(),
    ...overrides,
  };
}

function renderWithRouter(ui: ReactNode, initialPath = "/") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<div data-testid="login-page">Login</div>} />
        <Route
          path="/ingredients"
          element={<div data-testid="ingredients-page">Ingredientes</div>}
        />
        <Route path="/employees" element={<div data-testid="employees-page">Empleados</div>} />
        <Route path="*" element={ui} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  it("redirige a /login si no hay usuario", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: null }));

    renderWithRouter(
      <ProtectedRoute>
        <div data-testid="secret">Secreto</div>
      </ProtectedRoute>,
    );

    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.getByTestId("login-page")).toBeInTheDocument();
  });

  it("muestra el contenido si hay usuario", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: adminUser }));

    renderWithRouter(
      <ProtectedRoute>
        <div data-testid="secret">Secreto</div>
      </ProtectedRoute>,
    );

    expect(screen.getByTestId("secret")).toBeInTheDocument();
  });

  it("muestra skeleton mientras carga", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ loading: true }));

    renderWithRouter(
      <ProtectedRoute>
        <div data-testid="secret">Secreto</div>
      </ProtectedRoute>,
    );

    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.queryByTestId("login-page")).not.toBeInTheDocument();
  });

  it("muestra ErrorState con reintentar ante error de red", () => {
    mockUseAuth.mockReturnValue(
      baseAuthState({ error: "No se pudo verificar la sesión. Revisa tu conexión." }),
    );

    renderWithRouter(
      <ProtectedRoute>
        <div data-testid="secret">Secreto</div>
      </ProtectedRoute>,
    );

    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.getByText(/no se pudo verificar/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });
});

describe("RequireModule", () => {
  it("ADMIN puede acceder a dashboard_reports", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: adminUser }));

    renderWithRouter(
      <RequireModule module="dashboard_reports">
        <div data-testid="dashboard">Dashboard</div>
      </RequireModule>,
    );

    expect(screen.getByTestId("dashboard")).toBeInTheDocument();
  });

  it("INVENTARIO no puede acceder a dashboard_reports y redirige", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: inventarioUser }));

    renderWithRouter(
      <RequireModule module="dashboard_reports">
        <div data-testid="dashboard">Dashboard</div>
      </RequireModule>,
    );

    // INVENTARIO no tiene acceso a dashboard → redirige a /ingredients
    expect(screen.queryByTestId("dashboard")).not.toBeInTheDocument();
    expect(screen.getByTestId("ingredients-page")).toBeInTheDocument();
  });

  it("RRHH no puede acceder a ingredients y redirige a employees", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: rrhhUser }));

    renderWithRouter(
      <RequireModule module="ingredients_inventory">
        <div data-testid="ingredients">Ingredientes</div>
      </RequireModule>,
    );

    expect(screen.queryByTestId("ingredients")).not.toBeInTheDocument();
    expect(screen.getByTestId("employees-page")).toBeInTheDocument();
  });

  it("INVENTARIO puede acceder a ingredients_inventory", () => {
    mockUseAuth.mockReturnValue(baseAuthState({ user: inventarioUser }));

    renderWithRouter(
      <RequireModule module="ingredients_inventory">
        <div data-testid="ingredients">Ingredientes</div>
      </RequireModule>,
    );

    expect(screen.getByTestId("ingredients")).toBeInTheDocument();
  });
});
