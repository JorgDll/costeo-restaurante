import type { Role, UserDto } from "@costeo/shared";
import { vi } from "vitest";

/**
 * Doble de `fetch` para las pruebas de pantallas: cada ruta "MÉTODO /ruta"
 * (sin query) responde con un estado y un cuerpo. Registra las llamadas para
 * comprobar lo que la UI envió a la API.
 */
export interface MockReply {
  status?: number;
  body?: unknown;
}

type Handler = MockReply | ((call: RecordedCall) => MockReply);

export interface RecordedCall {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export function mockApi(routes: Record<string, Handler>) {
  const calls: RecordedCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const call: RecordedCall = {
      method,
      path,
      query: url.searchParams,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const handler = routes[`${method} ${path}`];
    if (!handler) {
      return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "Sin mock" } }), {
        status: 404,
      });
    }
    const reply = typeof handler === "function" ? handler(call) : handler;
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

export function apiError(status: number, code: string, message: string, details?: unknown[]) {
  return { status, body: { error: { code, message, ...(details ? { details } : {}) } } };
}

export function userWithRole(role: Role): UserDto {
  return {
    id: `user-${role}`,
    email: `${role.toLowerCase()}@demo.local`,
    fullName: `Usuario ${role}`,
    role,
    active: true,
    createdAt: "2026-12-15T17:00:00.000Z",
  };
}

export function authState(role: Role) {
  return {
    user: userWithRole(role),
    loading: false,
    error: null,
    setUser: vi.fn(),
    refresh: vi.fn(),
  };
}
