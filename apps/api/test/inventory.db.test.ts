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
import {
  createPrismaInventoryRepository,
  type InventoryRepository,
} from "../src/modules/inventory/repository";
import { recordStockMovements } from "../src/modules/inventory/service";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-05: inventario contra un PostgreSQL real (docs/TESTS.md). En el CI hay
 * un PostgreSQL 18 con las migraciones aplicadas (AC-INF-02); sin BD alcanzable
 * la suite se omite sola. Cubre lo que la memoria no puede probar: el bloqueo
 * de la fila del ingrediente (`SELECT … FOR NO KEY UPDATE`) contra solicitudes
 * simultáneas, la transacción todo o nada y el saldo acumulado del kardex
 * calculado en la BD (BR-20, BR-21b; AC-S2-08).
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";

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

describe.skipIf(!dbReachable)("IT-DB-05: inventario contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let inventory: InventoryRepository;
  let auth: { Authorization: string };
  let userId: string;

  /** Ingrediente nuevo con `grams` gramos en stock (una compra real → ENTRADA). */
  async function ingredienteConStock(grams: number): Promise<string> {
    const created = await request(app)
      .post("/api/v1/ingredients")
      .set(auth)
      .send({
        name: `Harina IT-DB ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Secos",
        baseUnit: "G",
        defaultPurchaseUnit: "KG",
      })
      .expect(201);
    const id = created.body.id as string;
    ingredientIds.push(id);
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: String(grams), unit: "G", totalPrice: "5.00" })
      .expect(201);
    return id;
  }

  const stockDe = async (id: string) => (await inventory.findStock(id))?.stock ?? "no existe";

  beforeAll(async () => {
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
    const env = parseEnv({ ...fakeEnv(), DATABASE_URL });
    inventory = createPrismaInventoryRepository(() => client);
    const deps: AppDeps = {
      users: createPrismaUserRepository(() => client),
      settings: createPrismaSettingsRepository(() => client, env.smtp.alertEmailTo),
      ingredients: createPrismaIngredientRepository(() => client),
      dishes: createPrismaDishRepository(() => client),
      inventory,
      employees: createPrismaEmployeeRepository(() => client),
      fixedExpenses: createPrismaFixedExpenseRepository(() => client),
      clock: systemClock,
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-inv-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB inventario ${RUN}`,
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
      if (ingredientIds.length > 0) {
        await client.inventoryMovement.deleteMany({
          where: { ingredientId: { in: ingredientIds } },
        });
        await client.purchase.deleteMany({ where: { ingredientId: { in: ingredientIds } } });
        await client.ingredient.deleteMany({ where: { id: { in: ingredientIds } } });
      }
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
    } finally {
      await client.$disconnect();
    }
  });

  it("BR-21b con mermas simultáneas sobre el mismo ingrediente el stock nunca baja de 0", async () => {
    const id = await ingredienteConStock(100);

    // 8 solicitudes de 30 g a la vez sobre 100 g: solo caben 3 (90 g).
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post("/api/v1/inventory/movements")
          .set(auth)
          .send({ ingredientId: id, type: "SALIDA_MERMA", quantity: "30" }),
      ),
    );
    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([201, 201, 201, 422, 422, 422, 422, 422]);
    for (const res of responses.filter((r) => r.status === 422)) {
      expect(res.body.error.details[0]).toMatchObject({ rule: "BR-21b", unit: "G" });
    }

    expect(await stockDe(id)).toBe("10");
    // La ENTRADA y exactamente 3 mermas: los rechazos no dejaron ni una fila.
    expect(await client.inventoryMovement.count({ where: { ingredientId: id } })).toBe(4);
  });

  it("BR-21b una solicitud con varios ingredientes es todo o nada en la BD", async () => {
    const suficiente = await ingredienteConStock(500);
    const escaso = await ingredienteConStock(50);

    await expect(
      recordStockMovements(
        { inventory },
        [
          {
            ingredientId: suficiente,
            type: "AJUSTE",
            quantityBase: "-100",
            reason: "Conteo IT-DB",
            createdById: userId,
          },
          {
            ingredientId: escaso,
            type: "AJUSTE",
            quantityBase: "-80",
            reason: "Conteo IT-DB",
            createdById: userId,
          },
        ],
        { requireActive: true },
      ),
    ).rejects.toMatchObject({
      statusCode: 422,
      details: [{ rule: "BR-21b", required: "80.000", available: "50.000" }],
    });

    // El ingrediente que sí alcanzaba tampoco se movió (transacción revertida).
    expect(await stockDe(suficiente)).toBe("500");
    expect(await stockDe(escaso)).toBe("50");
    expect(
      await client.inventoryMovement.count({
        where: { ingredientId: { in: [suficiente, escaso] } },
      }),
    ).toBe(2);
  });

  it("una merma y una desactivación simultáneas no dejan un movimiento en un ingrediente desactivado", async () => {
    const id = await ingredienteConStock(100);
    const [merma, baja] = await Promise.all([
      request(app)
        .post("/api/v1/inventory/movements")
        .set(auth)
        .send({ ingredientId: id, type: "SALIDA_MERMA", quantity: "10" }),
      request(app).patch(`/api/v1/ingredients/${id}`).set(auth).send({ active: false }),
    ]);
    expect(baja.status).toBe(200);
    // Si la merma ganó la carrera, quedó registrada; si no, se rechazó con 409.
    expect([201, 409]).toContain(merma.status);
    const after = await request(app)
      .post("/api/v1/inventory/movements")
      .set(auth)
      .send({ ingredientId: id, type: "SALIDA_MERMA", quantity: "1" });
    expect(after.status).toBe(409);
  });

  it("BR-20 el kardex calcula el saldo acumulado en la BD y lo conserva al paginar", async () => {
    const id = await ingredienteConStock(1000);
    for (const [type, quantity, reason] of [
      ["SALIDA_MERMA", "100", "Se cayó"],
      ["AJUSTE", "25.5", "Conteo: sobraban"],
      ["AJUSTE", "-300", "Conteo: faltaban"],
    ] as const) {
      await request(app)
        .post("/api/v1/inventory/movements")
        .set(auth)
        .send({ ingredientId: id, type, quantity, reason })
        .expect(201);
    }

    const page1 = await request(app)
      .get(`/api/v1/inventory/${id}/movements?page=1&pageSize=3`)
      .set(auth)
      .expect(200);
    const page2 = await request(app)
      .get(`/api/v1/inventory/${id}/movements?page=2&pageSize=3`)
      .set(auth)
      .expect(200);
    expect(page1.body.total).toBe(4);
    const rows = [...page1.body.data, ...page2.body.data].map(
      (m: { type: string; quantityBase: string; balanceAfter: string }) =>
        `${m.type} ${m.quantityBase} → ${m.balanceAfter}`,
    );
    expect(rows).toEqual([
      "AJUSTE -300.000 → 625.500",
      "AJUSTE 25.500 → 925.500",
      "SALIDA_MERMA -100.000 → 900.000",
      "ENTRADA 1000.000 → 1000.000",
    ]);

    const list = await request(app).get("/api/v1/inventory?q=Harina IT-DB").set(auth).expect(200);
    const mine = list.body.data.find((i: { ingredientId: string }) => i.ingredientId === id);
    expect(mine).toMatchObject({ stock: "625.500", status: "OK" });
  });

  it("solicitudes con los mismos ingredientes en orden cruzado no se interbloquean (refs #11)", async () => {
    const a = await ingredienteConStock(1000);
    const b = await ingredienteConStock(1000);
    const lote = (first: string, second: string) =>
      recordStockMovements(
        { inventory },
        [first, second].map((ingredientId) => ({
          ingredientId,
          type: "AJUSTE" as const,
          quantityBase: "-10",
          reason: "Conteo cruzado IT-DB",
          createdById: userId,
        })),
        { requireActive: true },
      );
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? lote(a, b) : lote(b, a))),
    );
    expect(results).toHaveLength(10);
    expect(await stockDe(a)).toBe("900");
    expect(await stockDe(b)).toBe("900");
  });

  it("BR-21b el redondeo a 3 decimales ocurre antes de comparar y la BD guarda el valor redondeado (refs #11)", async () => {
    const id = await ingredienteConStock(100);
    await request(app)
      .post("/api/v1/inventory/movements")
      .set(auth)
      .send({ ingredientId: id, type: "AJUSTE", quantity: "-99.999", reason: "Deja 0.001" })
      .expect(201);
    expect(await stockDe(id)).toBe("0.001");
    const ajuste = () => ({
      ingredientId: id,
      type: "AJUSTE" as const,
      quantityBase: "-0.0005",
      reason: "Medio miligramo IT-DB",
      createdById: userId,
    });
    await expect(
      recordStockMovements({ inventory }, [ajuste(), ajuste()], { requireActive: true }),
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(await stockDe(id)).toBe("0.001");
    await recordStockMovements({ inventory }, [ajuste()], { requireActive: true });
    expect(await stockDe(id)).toBe("0");
  });
});
