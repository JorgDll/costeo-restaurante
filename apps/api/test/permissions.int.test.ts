import { hasPermission, PERMISSION_MODULES, ROLES } from "@costeo/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { PENDING_MODULES, PROTECTED_ENDPOINTS } from "./helpers/endpoints";
import { EXPECTED_CASES } from "./helpers/expected-permissions";
import { buildTestApp } from "./helpers/memory";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

describe("IT-AUTH-02: matriz de roles BR-42 recorrida endpoint por endpoint", () => {
  it.each(EXPECTED_CASES)(
    "BR-42 $role $method $path -> $expected",
    async ({ role, method, path, expected }) => {
      const { app, tokenFor, seeded } = await buildTestApp();
      const user = { ADMIN: seeded.admin, INVENTARIO: seeded.inventario, RRHH: seeded.rrhh }[role];
      const res = await request(app)
        [method](path.replaceAll(":id", MISSING_ID))
        .set("Authorization", `Bearer ${await tokenFor(user)}`)
        .send({});
      if (expected === "pasa") {
        // Pasa la autorización: puede dar 200, 400 (cuerpo vacío) o 404, nunca 401/403.
        expect([401, 403]).not.toContain(res.status);
      } else {
        expect(res.status).toBe(expected);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }
    },
  );

  it("la tabla literal coincide con PERMISSION_MATRIX en los endpoints registrados", () => {
    // Vigila que las dos fuentes no se desvíen: las filas de PROTECTED_ENDPOINTS salen de la matriz.
    for (const endpoint of PROTECTED_ENDPOINTS) {
      for (const role of ROLES) {
        const fila = EXPECTED_CASES.find(
          (caso) =>
            caso.role === role && caso.method === endpoint.method && caso.path === endpoint.path,
        );
        expect(fila, `${role} ${endpoint.method} ${endpoint.path}`).toBeDefined();
        expect(fila?.expected === "pasa").toBe(
          hasPermission(role, endpoint.module, endpoint.action),
        );
      }
    }
  });

  it.each(PROTECTED_ENDPOINTS)(
    "AC-AUTH-02 $method $path sin token responde 401",
    async (endpoint) => {
      const { app } = await buildTestApp();
      const res = await request(app)
        [endpoint.method](endpoint.path.replaceAll(":id", MISSING_ID))
        .send({});
      expect(res.status).toBe(401);
    },
  );

  it("cada módulo de la matriz tiene endpoints registrados o figura como pendiente", () => {
    const cubiertos = new Set(PROTECTED_ENDPOINTS.map((endpoint) => endpoint.module));
    for (const modulo of PERMISSION_MODULES) {
      expect(cubiertos.has(modulo) !== PENDING_MODULES.includes(modulo)).toBe(true);
    }
  });
});
