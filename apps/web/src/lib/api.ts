import type { LoginInput, UserDto } from "@costeo/shared";

/**
 * Cliente HTTP para la API de Costeo.
 *
 * El token vive en memoria (variable de módulo) y se persiste en
 * sessionStorage para sobrevivir recargas de pestaña. Nunca se guarda
 * en localStorage (más expuesto a XSS).
 *
 * Todas las peticiones pasan por `request()`, que añade el header
 * Authorization y notifica a los suscriptores ante un 401.
 */

const API_BASE = "/api/v1";

let token: string | null = sessionStorage.getItem("costeo:token");

/** Callbacks registrados para notificar de un 401 (sesión expirada). */
const unauthorizedCallbacks: Array<() => void> = [];

interface LoginResponse {
  token: string;
  expiresIn: string;
  user: UserDto;
}

/**
 * Detalle de un error de la API (docs/API.md, "Errores"): Zod lo da con
 * `path`; una regla del motor o de negocio, con `rule` (y a veces más datos).
 */
export interface ApiErrorDetail {
  path?: string;
  rule?: string;
  message: string;
  [extra: string]: unknown;
}

interface ApiError {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

/**
 * Petición genérica con manejo de 401 → notifica a los suscriptores
 * (AuthProvider) para que limpien la sesión y redirijan a /login.
 * Los módulos de `features/` la usan a través de `apiGet`, `apiSend`, etc.
 */
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiRequestError("NETWORK_ERROR", "Error de conexión.", 0);
  }

  if (response.status === 401) {
    clearToken();
    // Notificar a los suscriptores (AuthProvider navega sin recargar)
    for (const cb of unauthorizedCallbacks) {
      try {
        cb();
      } catch {
        // Un fallo en un callback no debe romper la cadena
      }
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
    public details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

/* ──────────────────────────────────────────────
 * Helpers para los módulos de features/
 * ────────────────────────────────────────────── */

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { signal });
}

export function apiSend<T>(
  method: "POST" | "PATCH" | "PUT",
  path: string,
  body: unknown,
): Promise<T> {
  return request<T>(path, { method, body: JSON.stringify(body) });
}

/**
 * Descarga un archivo (xlsx, pdf) con la sesión actual y lo entrega al navegador.
 * El nombre sale de `Content-Disposition`; los errores de la API se lanzan igual que en `request`.
 */
export async function apiDownload(path: string): Promise<void> {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { headers });
  } catch {
    throw new ApiRequestError("NETWORK_ERROR", "Error de conexión.", 0);
  }
  if (response.status === 401) {
    clearToken();
    for (const cb of unauthorizedCallbacks) cb();
    throw new ApiRequestError("UNAUTHENTICATED", "Sesión expirada.", 401);
  }
  if (!response.ok) {
    let error: ApiError = { code: "INTERNAL", message: "No se pudo generar el archivo." };
    try {
      const body = await response.json();
      if (body.error) error = body.error;
    } catch {
      // Sin cuerpo JSON
    }
    throw new ApiRequestError(error.code, error.message, response.status, error.details);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "reporte";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function apiDelete(path: string): Promise<void> {
  return request<void>(path, { method: "DELETE" });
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
  // No redirigimos aquí: AuthProvider escucha el cambio y navega.
  // Los componentes que llaman logout() deben navegar explícitamente.
}

/**
 * Registra un callback que se ejecuta cuando la API responde 401.
 * Devuelve una función para desuscribirse.
 */
export function onUnauthorized(cb: () => void): () => void {
  unauthorizedCallbacks.push(cb);
  return () => {
    const idx = unauthorizedCallbacks.indexOf(cb);
    if (idx >= 0) unauthorizedCallbacks.splice(idx, 1);
  };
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
