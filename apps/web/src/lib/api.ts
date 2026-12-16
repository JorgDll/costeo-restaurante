import type { LoginInput, UserDto } from "@costeo/shared";

/**
 * Cliente HTTP para la API de Costeo.
 *
 * El token vive en memoria (variable de módulo) y se persiste en
 * sessionStorage para sobrevivir recargas de pestaña. Nunca se guarda
 * en localStorage (más expuesto a XSS).
 *
 * Todas las peticiones pasan por `request()`, que añade el header
 * Authorization y redirige a /login ante un 401.
 */

const API_BASE = "/api/v1";

let token: string | null = sessionStorage.getItem("costeo:token");

interface LoginResponse {
  token: string;
  expiresIn: string;
  user: UserDto;
}

interface ApiError {
  code: string;
  message: string;
  details?: { path: string; message: string }[];
}

/**
 * Petición genérica con manejo de 401 → redirección a login.
 */
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearToken();
    // Solo redirigir si no estamos ya en /login
    if (!window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
    throw new ApiRequestError("UNAUTHENTICATED", "Sesión expirada.", 401);
  }

  if (!response.ok) {
    let error: ApiError = { code: "INTERNAL", message: "Error desconocido." };
    try {
      const body = await response.json();
      if (body.error) error = body.error;
    } catch {
      // Sin cuerpo JSON
    }
    throw new ApiRequestError(error.code, error.message, response.status, error.details);
  }

  // Respuestas sin cuerpo (204)
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/** Error con código de la API (ERROR_CODES del contrato). */
export class ApiRequestError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

/* ──────────────────────────────────────────────
 * Auth
 * ────────────────────────────────────────────── */

export async function login(input: LoginInput): Promise<LoginResponse> {
  const result = await request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  setToken(result.token);
  return result;
}

export async function getMe(): Promise<UserDto> {
  return request<UserDto>("/auth/me");
}

export function logout(): void {
  clearToken();
  window.location.href = "/login";
}

function setToken(value: string): void {
  token = value;
  sessionStorage.setItem("costeo:token", value);
}

function clearToken(): void {
  token = null;
  sessionStorage.removeItem("costeo:token");
}

export function getToken(): string | null {
  return token;
}

export function isAuthenticated(): boolean {
  return token !== null;
}

/* ──────────────────────────────────────────────
 * Health
 * ────────────────────────────────────────────── */

interface HealthResponse {
  status: string;
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/health`);
  if (!response.ok) {
    throw new Error(`La API respondió ${response.status}`);
  }
  return (await response.json()) as HealthResponse;
}
