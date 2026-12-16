import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import { systemClock } from "../src/lib/clock";
import { fakeEnv } from "./helpers/fakeEnv";
import {
  buildTestApp,
  createMemoryDishRepository,
  createMemoryIngredientRepository,
  createMemoryInventoryRepository,
  createMemorySettingsRepository,
  createMemoryUserRepository,
} from "./helpers/memory";
import {
  createMemoryEmployeeRepository,
  createMemoryFixedExpenseRepository,
} from "./helpers/memory-opex";

/**
 * IT-INF-03: `TRUST_PROXY` le dice a Express qué proxy de reenvío es de fiar
 * para que el límite de intentos de login (BR-44) cuente la IP real del
 * cliente y no la del Nginx Proxy Manager.
 */

/** App con el repositorio de usuarios en memoria (sin PostgreSQL). */
function buildAppConProxy(overrides: Record<string, string | undefined>, loginRateLimit: number) {
  const env = parseEnv(fakeEnv(overrides));
  const ingredients = createMemoryIngredientRepository();
  const deps = {
    users: createMemoryUserRepository(),
    settings: createMemorySettingsRepository(),
    ingredients,
    dishes: createMemoryDishRepository(ingredients),
    inventory: createMemoryInventoryRepository(ingredients),
    employees: createMemoryEmployeeRepository(),
    fixedExpenses: createMemoryFixedExpenseRepository(),
    clock: systemClock,
  };
  return createApp(env, deps, { loginRateLimit: { limit: loginRateLimit, windowMs: 60_000 } });
}

describe("IT-INF-03: TRUST_PROXY y el límite de login", () => {
  it("sin TRUST_PROXY el límite cuenta la IP del socket: dos X-Forwarded-For distintos no se separan", async () => {
    const { app } = await buildTestApp({
      loginRateLimit: { limit: 2, windowMs: 60_000 },
    });
    const intento = (xff: string) =>
      request(app).post("/api/v1/auth/login").set("X-Forwarded-For", xff).send({
        email: "admin@demo.local",
        password: "mala",
      });
    await intento("203.0.113.10").expect(401);
    await intento("203.0.113.11").expect(401);
    // El socket es la misma IP real en las tres peticiones: la tercera ya
    // agota el cupo de 2 y responde 429.
    const res = await intento("203.0.113.12").expect(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
  });

  it("con TRUST_PROXY=1 el límite usa la IP de X-Forwarded-For: cada IP cuenta aparte", async () => {
    const appConProxy = buildAppConProxy({ TRUST_PROXY: "1" }, 2);
    expect(appConProxy.get("trust proxy")).toBe(1);

    const intento = (xff: string) =>
      request(appConProxy)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", xff)
        .send({ email: "admin@demo.local", password: "mala" });

    // Dos IPs distintas: cada una con su propio cupo de 2 intentos.
    await intento("203.0.113.10").expect(401);
    await intento("203.0.113.10").expect(401);
    await intento("203.0.113.11").expect(401);
    await intento("203.0.113.11").expect(401);
    // La tercera petición de la primera IP ya agota su cupo.
    await intento("203.0.113.10").expect(429);
    // La segunda IP también agota el suyo, pero por separado.
    await intento("203.0.113.11").expect(429);
  });

  it("con TRUST_PROXY=1 la IP de X-Forwarded-For es la que usa el limitador", async () => {
    const appLimitado = buildAppConProxy({ TRUST_PROXY: "1" }, 1);
    const intento = (xff: string) =>
      request(appLimitado)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", xff)
        .send({ email: "admin@demo.local", password: "mala" });

    await intento("198.51.100.5").expect(401);
    // Misma IP, segundo intento: la cuota se agota.
    await intento("198.51.100.5").expect(429);
    // Otra IP: cuota nueva.
    await intento("198.51.100.6").expect(401);
  });

  it("con TRUST_PROXY=true el limitador usa la IP de X-Forwarded-For: cada IP cuenta aparte", async () => {
    const appConProxy = buildAppConProxy({ TRUST_PROXY: "true" }, 2);
    expect(appConProxy.get("trust proxy")).toBe(true);

    const intento = (xff: string) =>
      request(appConProxy)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", xff)
        .send({ email: "admin@demo.local", password: "mala" });

    // Dos IPs distintas: cada una con su propio cupo de 2 intentos.
    await intento("203.0.113.20").expect(401);
    await intento("203.0.113.20").expect(401);
    await intento("203.0.113.21").expect(401);
    await intento("203.0.113.21").expect(401);
    // La tercera petición de la primera IP ya agota su cupo.
    await intento("203.0.113.20").expect(429);
    // La segunda IP también agota el suyo, pero por separado.
    await intento("203.0.113.21").expect(429);
  });

  it("con TRUST_PROXY=0 el limitador cuenta la IP del socket, como con false", async () => {
    const app = buildAppConProxy({ TRUST_PROXY: "0" }, 1);
    expect(app.get("trust proxy")).toBe(false);

    const intento = (xff: string) =>
      request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", xff)
        .send({ email: "admin@demo.local", password: "mala" });

    await intento("198.51.100.9").expect(401);
    // Otra cabecera, pero la misma IP real (el socket): también se bloquea.
    await intento("198.51.100.10").expect(429);
  });

  it("con TRUST_PROXY=false el limitador ignora X-Forwarded-For", async () => {
    const app = buildAppConProxy({ TRUST_PROXY: "false" }, 1);
    const intento = (xff: string) =>
      request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", xff)
        .send({ email: "admin@demo.local", password: "mala" });

    await intento("198.51.100.7").expect(401);
    // Otra cabecera, pero la misma IP real (el socket): también se bloquea.
    await intento("198.51.100.8").expect(429);
  });
});
