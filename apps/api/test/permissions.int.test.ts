import { hasPermission, PERMISSION_MODULES, ROLES } from "@costeo/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { PENDING_MODULES, PROTECTED_ENDPOINTS } from "./helpers/endpoints";
import { buildTestApp } from "./helpers/memory";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

const casos = PROTECTED_ENDPOINTS.flatMap((endpoint) =>
  ROLES.map((role) => ({
    endpoint,
    role,
    permitido: hasPermission(role, endpoint.module, endpoint.action),
  })),
);

describe("IT-AUTH-02: matriz de roles BR-42 recorrida endpoint por endpoint", () => {
  it.each(casos)(
    "BR-42 $endpoint.method $endpoint.path con $role -> $permitido",
    async ({ endpoint, role, permitido }) => {
      const { app, tokenFor, seeded } = await buildTestApp();
      const user = { ADMIN: seeded.admin, INVENTARIO: seeded.inventario, RRHH: seeded.rrhh }[role];
      const res = await request(app)
        [endpoint.method](endpoint.path.replace(":id", MISSING_ID))
        .set("Authorization", `Bearer ${await tokenFor(user)}`)
        .send({});
      if (permitido) {
        // Pasa la autorización: puede dar 200, 400 (cuerpo vacío) o 404, nunca 401/403.
        expect([401, 403]).not.toContain(res.status);
      } else {
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }
    },
  );

  it.each(PROTECTED_ENDPOINTS)(
    "AC-AUTH-02 $method $path sin token responde 401",
    async (endpoint) => {
      const { app } = await buildTestApp();
      const res = await request(app)
        [endpoint.method](endpoint.path.replace(":id", MISSING_ID))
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
