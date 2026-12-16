import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import type { AppDeps } from "../src/deps";
import { systemClock } from "../src/lib/clock";
import { hashPassword } from "../src/modules/auth/password";
import { createPrismaDishRepository } from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../src/modules/inventory/repository";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-07: gastos fijos contra un PostgreSQL real (docs/TESTS.md). En
 * el CI hay un PostgreSQL 18 con las migraciones aplicadas; sin BD alcanzable
 * la suite se omite sola. Cubre lo que la memoria no puede: el monto `numeric(12,2)`
 * y las fechas `@db.Date` de vigencia reales (BR-30).
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";

/** ¿Hay una BD de pruebas alcanzable? Si no, la suite se omite (docs/TESTS.md). */
async function probeDatabase(url: string): Promise<boolean> {
  try {
    const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    try {
      const ping = client.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
      );
      const timeout = new Promise<false>((resolve) => {
        setTimeout(() => resolve(false), 5_000).unref();
      });
      return await Promise.race([ping, timeout]);
    } finally {
      await client.$disconnect();
    }
  } catch {
    return false;
  }
}

const dbReachable = DATABASE_URL !== "" && (await probeDatabase(DATABASE_URL));

describe.skipIf(!dbReachable)("IT-DB-07: gastos fijos contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const expenseIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;

  /** Empleado de la corrida (nombre único, BR-46: ficticio); lo registra para la limpieza. */
  async function crearGasto(overrides: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(auth)
      .send({
        category: "OTROS",
        description: `Gasto IT-DB ${RUN} ${randomUUID().slice(0, 6)} (demo)`,
        amount: "240.00",
        periodicity: "ANUAL",
        startsOn: "2031-01-01",
        ...overrides,
      })
      .expect(201);
    expenseIds.push(res.body.id as string);
    return res;
  }

  beforeAll(async () => {
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
    const env = parseEnv({ ...fakeEnv(), DATABASE_URL });
    const deps: AppDeps = {
      users: createPrismaUserRepository(() => client),
      settings: createPrismaSettingsRepository(() => client, env.smtp.alertEmailTo),
      ingredients: createPrismaIngredientRepository(() => client),
      dishes: createPrismaDishRepository(() => client),
      inventory: createPrismaInventoryRepository(() => client),
      employees: createPrismaEmployeeRepository(() => client),
      fixedExpenses: createPrismaFixedExpenseRepository(() => client),
      clock: systemClock,
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-s3g-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB S3 ${RUN}`,
        role: "ADMIN",
      },
    });
    userId = user.id;
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    auth = { Authorization: `Bearer ${login.body.token}` };
  });

  afterAll(async () => {
    if (client === undefined) return;
    try {
      // Orden inverso a las FK RESTRICT: gastos y el usuario.
      if (expenseIds.length > 0) {
        await client.fixedExpense.deleteMany({ where: { id: { in: expenseIds } } });
      }
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
    } finally {
      await client.$disconnect();
    }
  });

  it("BR-30 un gasto anual aporta monto ÷ 12 y fuera de vigencia no cuenta", async () => {
    const anual = await crearGasto({ amount: "100.00" });
    const viejo = await crearGasto({
      periodicity: "MENSUAL",
      amount: "500.00",
      startsOn: "2031-01-01",
      endsOn: "2031-05-31",
    });
    expect(anual.body).toMatchObject({ amount: "100.00", startsOn: "2031-01-01", endsOn: null });

    const marzo = await request(app)
      .get("/api/v1/fixed-expenses?month=2031-03&pageSize=100")
      .set(auth)
      .expect(200);
    const of = (id: string) => marzo.body.data.find((e: { id: string }) => e.id === id);
    expect(of(anual.body.id)).toMatchObject({ monthAmount: "8.33", inForce: true });
    expect(of(viejo.body.id)).toMatchObject({ monthAmount: "500.00", inForce: true });

    const julio = await request(app)
      .get("/api/v1/fixed-expenses?month=2031-07&pageSize=100")
      .set(auth)
      .expect(200);
    const julioViejo = julio.body.data.find((e: { id: string }) => e.id === viejo.body.id);
    expect(julioViejo).toMatchObject({ monthAmount: "0.00", inForce: false });

    const baja = await request(app)
      .patch(`/api/v1/fixed-expenses/${anual.body.id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);
    expect(baja.body.active).toBe(false);
    expect(baja.body.endsOn).not.toBeNull();
    await request(app)
      .patch("/api/v1/fixed-expenses/00000000-0000-4000-8000-000000000000")
      .set(auth)
      .send({ active: false })
      .expect(404);
  });
});
