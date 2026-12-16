import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ToastProvider } from "../components";
import { AuthProvider } from "../lib/auth";
import LoginPage from "../routes/LoginPage";

/**
 * Mock Service Worker para simular la API.
 */
const server = setupServer(
  // Login exitoso
  http.post("/api/v1/auth/login", async ({ request }) => {
    const body = (await request.json()) as { email: string; password: string };

    if (body.email === "admin@demo.local" && body.password === "AdminDemo1234") {
      return HttpResponse.json({
        token: "mock-jwt-token",
        expiresIn: "8h",
        user: {
          id: "user-1",
          email: "admin@demo.local",
          fullName: "Administrador Demo",
          role: "ADMIN",
          active: true,
          createdAt: "2026-12-15T17:00:00.000Z",
        },
      });
    }

    // Credenciales inválidas (mismo mensaje para correo o contraseña incorrectos)
    return HttpResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Correo o contraseña incorrectos." } },
      { status: 401 },
    );
  }),

  // Rate limiting
  http.post("/api/v1/auth/login", () => {
    return HttpResponse.json(
      { error: { code: "RATE_LIMITED", message: "Demasiados intentos." } },
      { status: 429 },
    );
  }),
);

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  sessionStorage.clear();
});
afterAll(() => server.close());

/**
 * Helper para renderizar la página de login con los providers necesarios.
 */
function renderLogin(initialRoute = "/login") {
  const router = createMemoryRouter(
    [
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        path: "/dashboard",
        element: <div data-testid="dashboard">Dashboard</div>,
      },
    ],
    {
      initialEntries: [initialRoute],
    },
  );

  render(
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>,
  );

  return router;
}

describe("LoginPage", () => {
  it("muestra el formulario de login", () => {
    renderLogin();

    expect(screen.getByLabelText(/correo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/contraseña/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /iniciar sesión/i })).toBeInTheDocument();
  });

  it("con credenciales válidas, inicia sesión y redirige al dashboard", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText(/correo/i), "admin@demo.local");
    await user.type(screen.getByLabelText(/contraseña/i), "AdminDemo1234");
    await user.click(screen.getByRole("button", { name: /iniciar sesión/i }));

    await waitFor(
      () => {
        expect(screen.getByTestId("dashboard")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    // El token debe estar guardado
    expect(sessionStorage.getItem("costeo:token")).toBe("mock-jwt-token");
  });

  it("con credenciales inválidas, muestra error", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText(/correo/i), "wrong@email.com");
    await user.type(screen.getByLabelText(/contraseña/i), "wrongpassword");
    await user.click(screen.getByRole("button", { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/correo o contraseña incorrectos/i);
    });
  });
});
