import type { Role } from "@costeo/shared";

/**
 * Esperados de IT-AUTH-02 escritos a mano desde la tabla BR-42 de
 * BUSINESS_RULES.md, a propósito independientes de `PERMISSION_MATRIX` y
 * `hasPermission`: si alguien cambia la matriz por error, esta tabla lo delata.
 * Estado esperado: 403 = rol sin permiso; "pasa" = la autorización lo deja
 * llegar al handler (no 401/403).
 */
export interface ExpectedCase {
  role: Role;
  method: "get" | "post" | "put" | "patch";
  path: string;
  expected: 403 | "pasa";
}

const endpointsSoloAdmin: Array<Pick<ExpectedCase, "method" | "path">> = [
  { method: "get", path: "/api/v1/users" },
  { method: "post", path: "/api/v1/users" },
  { method: "patch", path: "/api/v1/users/:id" },
  { method: "get", path: "/api/v1/settings" },
  { method: "put", path: "/api/v1/settings" },
];

export const EXPECTED_CASES: ExpectedCase[] = [
  ...endpointsSoloAdmin.flatMap(({ method, path }): ExpectedCase[] => [
    { role: "ADMIN", method, path, expected: "pasa" },
    { role: "INVENTARIO", method, path, expected: 403 },
    { role: "RRHH", method, path, expected: 403 },
  ]),
  // /auth/me: cualquier rol autenticado.
  { role: "ADMIN", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
  { role: "INVENTARIO", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
  { role: "RRHH", method: "get", path: "/api/v1/auth/me", expected: "pasa" },
];
