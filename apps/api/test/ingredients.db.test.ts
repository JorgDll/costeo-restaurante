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
 * IT-DB-02: repositorio Prisma de ingredientes contra un PostgreSQL real
 * (docs/TESTS.md). En el CI hay un PostgreSQL 18 con las migraciones aplicadas
 * (`services: postgres` del workflow, AC-INF-02); sin BD alcanzable la suite
 * se omite sola. Cubre la compra + ENTRADA en la transacción, el costo guardado
 * con los 6 decimales de la columna y los rechazos que antes de #6 llegaban a
 * la BD y devolvían 500.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";

/** ¿Hay una BD de pruebas alcanzable? Si no, la suite se omite (docs/TESTS.md). */
async function probeDatabase(url: string): Promise<boolean> {
  try {
    const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    try {
      // Un ping corto: la respuesta maneja su propio rechazo para no dejar
      // una promesa colgando si gana el temporizador.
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

describe.skipIf(!dbReachable)("IT-DB-02: ingredientes contra PostgreSQL real", () => {
  // Nombres únicos por corrida: la BD de pruebas puede traer datos de antes.
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;

  /** Ingrediente nuevo con nombre único; encadena `.expect(…)` como en supertest. */
  function crearIngrediente(overrides: Record<string, unknown> = {}) {
    return request(app)
      .post("/api/v1/ingredients")
      .set(auth)
      .send({
        name: `Carne de res IT-DB ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Carnes",
        baseUnit: "G",
        defaultPurchaseUnit: "KG",
        ...overrides,
      });
  }

  /** Crea un ingrediente válido y lo registra para la limpieza del afterAll. */
  async function crearIngredienteValido(overrides: Record<string, unknown> = {}) {
    const res = await crearIngrediente(overrides).expect(201);
    ingredientIds.push(res.body.id as string);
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

    // Usuario ficticio de la corrida (BR-46), para el token de ADMIN.
    const email = `it-db-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB ${RUN}`,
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
      // Orden inverso a las FK RESTRICT del esquema: movimientos, compras,
      // ingredientes y al final el usuario de la corrida.
      if (ingredientIds.length > 0) {
        await client.inventoryMovement.deleteMany({
          where: { ingredientId: { in: ingredientIds } },
        });
        await client.purchase.deleteMany({ where: { ingredientId: { in: ingredientIds } } });
        await client.ingredient.deleteMany({ where: { id: { in: ingredientIds } } });
      }
      if (userId !== undefined) {
        await client.user.delete({ where: { id: userId } });
      }
    } finally {
      await client.$disconnect();
    }
  });

  it("BR-20 registra la compra y su ENTRADA en la misma transacción", async () => {
    const created = await crearIngredienteValido();

    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: "5",
        unit: "KG",
        totalPrice: "47.50",
        supplier: "Mercado de Abastos",
      })
      .expect(201);

    // Caso de referencia de BR-05: $47.50 por 5 kg → $0.0095/g.
    expect(res.body.purchase).toMatchObject({
      ingredientId: created.body.id,
      purchasedAt: "2026-12-08",
      quantity: "5.000",
      unit: "KG",
      totalPrice: "47.50",
      unitCostBase: "0.0095",
    });
    expect(res.body.ingredient).toMatchObject({
      stock: "5000.000",
      currentUnitCost: "0.0095",
      missingPrice: false,
    });

    // La ENTRADA acompaña a la compra (misma transacción, BR-20).
    const movement = await client.inventoryMovement.findFirst({
      where: { ingredientId: created.body.id },
    });
    expect(movement).not.toBeNull();
    expect(movement).toMatchObject({ type: "ENTRADA", purchaseId: res.body.purchase.id });
    expect(movement?.quantityBase.toFixed(3)).toBe("5000.000");

    // El costo quedó guardado con los 6 decimales de numeric(14,6) (refs #6).
    const purchase = await client.purchase.findUnique({ where: { id: res.body.purchase.id } });
    expect(purchase?.unitCostBase.toFixed(6)).toBe("0.009500");
  });

  it("BR-02 guarda el costo vigente redondeado a los 6 decimales de la columna", async () => {
    const created = await crearIngredienteValido();
    // $1.00 ÷ 1500 g = $0.0006666…/g: la columna numeric(14,6) guarda 0.000667
    // (half-up), y el repositorio de pruebas guarda exactamente lo mismo.
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1500", unit: "G", totalPrice: "1.00" })
      .expect(201);

    // La presentación viaja con 4 decimales (BR-02); el guardado, con 6.
    expect(res.body.purchase.unitCostBase).toBe("0.0007");
    const purchase = await client.purchase.findUnique({ where: { id: res.body.purchase.id } });
    expect(purchase?.unitCostBase.toFixed(6)).toBe("0.000667");

    const detail = await request(app)
      .get(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .expect(200);
    expect(detail.body.currentUnitCost).toBe("0.0007");
  });

  it("BR-09 un wastePct de más de 2 decimales responde 400; 99.99 sí cabe", async () => {
    // Antes de #6, "99.999" pasaba Zod y la BD lo redondeaba a 100: el CHECK
    // waste_pct < 100 reventaba con 500.
    const noventaYNueve = await crearIngrediente({ wastePct: "99.999" }).expect(400);
    expect(noventaYNueve.body.error.details[0].path).toBe("wastePct");

    await crearIngrediente({ wastePct: "10.123" }).expect(400);

    // El máximo válido pasa el CHECK contra la columna numeric(5,2) real.
    const limite = await crearIngredienteValido({ wastePct: "99.99" });
    expect(limite.body.wastePct).toBe("99.99");

    await request(app)
      .patch(`/api/v1/ingredients/${limite.body.id}`)
      .set(auth)
      .send({ wastePct: "99.999" })
      .expect(400);
  });

  it("BR-11 una referencia de otra unidad base responde 400 sin tocar la BD", async () => {
    // huevo mide su merma en u; el ingrediente de esta suite es g (refs #6).
    const res = await crearIngrediente({ wasteReferenceKey: "huevo" }).expect(400);
    expect(res.body.error.details[0].rule).toBe("BR-11");
  });

  it("BR-05 rechaza la compra cuyo costo redondeado a 6 decimales sería 0.000000", async () => {
    const created = await crearIngredienteValido();
    // $0.01 ÷ 20 000 kg (20 000 000 g) = $0.0000000005/g → 0.000000 en la
    // columna: el ingrediente no puede quedar con costo 0 (BR-08).
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "20000", unit: "KG", totalPrice: "0.01" })
      .expect(400);
    expect(res.body.error.details[0].rule).toBe("BR-05");

    // La transacción nunca corrió: sin compra ni movimiento.
    expect(await client.purchase.count({ where: { ingredientId: created.body.id } })).toBe(0);
    expect(await client.inventoryMovement.count({ where: { ingredientId: created.body.id } })).toBe(
      0,
    );
    const detail = await request(app)
      .get(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .expect(200);
    expect(detail.body.missingPrice).toBe(true);
  });

  it("numeric(12,3) la compra que desborda la cantidad en unidad base responde 400", async () => {
    const created = await crearIngredienteValido();
    // 999 999 999 kg × 1000 = 999 999 999 000 g: no cabe en numeric(12,3) y la
    // transacción reventaba con 500; ahora responde 400 con el campo indicado.
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: "999999999",
        unit: "KG",
        totalPrice: "9999999999.99",
      })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("quantity");

    // minStock en el límite exacto de la columna sí se guarda.
    const edited = await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ minStock: "999999999.999" })
      .expect(200);
    expect(edited.body.minStock).toBe("999999999.999");
  });
});
