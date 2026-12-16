import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import { fakeEnv } from "./helpers/fakeEnv";
import { createMemorySettingsRepository, createMemoryUserRepository } from "./helpers/memory";

/**
 * IT-INF-01: en producción Express sirve el build de la SPA (una sola imagen)
 * y devuelve el `index.html` en las rutas que no son de la API.
 */

let distPath: string;

beforeAll(() => {
  distPath = mkdtempSync(join(tmpdir(), "costeo-web-"));
  mkdirSync(join(distPath, "assets"), { recursive: true });
  writeFileSync(
    join(distPath, "index.html"),
    '<!doctype html><html lang="es"><body><div id="root"></div></body></html>',
  );
  writeFileSync(join(distPath, "assets", "app-abc123.js"), "console.log('costeo');");
});

afterAll(() => {
  rmSync(distPath, { recursive: true, force: true });
});

function buildApp(overrides: Record<string, string | undefined> = {}) {
  const env = parseEnv(fakeEnv({ WEB_DIST_PATH: distPath, ...overrides }));
  const deps = { users: createMemoryUserRepository(), settings: createMemorySettingsRepository() };
  return createApp(env, deps, { loginRateLimit: false });
}

describe("IT-INF-01: Express sirve el build de la web", () => {
  it("una ruta de la SPA (no /api ni /health) devuelve el index.html", async () => {
    const app = buildApp();
    const res = await request(app).get("/platos").expect(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain('<div id="root">');
  });

  it("la raíz también devuelve el index.html", async () => {
    const app = buildApp();
    const res = await request(app).get("/").expect(200);
    expect(res.text).toContain('<div id="root">');
  });

  it("un asset con hash se sirve como archivo estático", async () => {
    const app = buildApp();
    const res = await request(app).get("/assets/app-abc123.js").expect(200);
    expect(res.text).toContain("costeo");
    expect(res.headers["cache-control"]).toContain("immutable");
  });

  it("las rutas de la API no reciben el index.html: /api/v1/health responde JSON", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/v1/health").expect(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("una ruta de la API inexistente responde 404 en JSON, no el index.html", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/v1/no-existe").expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.headers["content-type"]).toMatch(/application\/json/);
  });

  it("una ruta /health que no existe en la API tampoco recibe el index.html", async () => {
    const app = buildApp();
    const res = await request(app).get("/health").expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("si el build no existe, la API sigue respondiendo (desarrollo con Vite)", async () => {
    const env = parseEnv(fakeEnv({ WEB_DIST_PATH: join(distPath, "no-existe") }));
    const deps = {
      users: createMemoryUserRepository(),
      settings: createMemorySettingsRepository(),
    };
    const app = createApp(env, deps, { loginRateLimit: false });
    await request(app).get("/api/v1/health").expect(200);
    const res = await request(app).get("/platos").expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("no se puede escapar de la raíz del build con ..", async () => {
    const app = buildApp();
    // Ruta codificada: el cliente HTTP no la normaliza, llega tal cual.
    const res = await request(app).get("/%2e%2e/%2e%2e/package.json");
    // Nunca se entrega un archivo fuera de la raíz del build: o bien se
    // bloquea, o bien cae en el index.html de la SPA.
    expect(res.text).not.toContain('"name": "costeo-restaurante"');
    expect(res.text).not.toContain("pnpm-workspace");
    if (res.status === 200) {
      expect(res.text).toContain('<div id="root">');
    } else {
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
  });
});
