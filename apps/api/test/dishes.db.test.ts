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
import {
  createPrismaDishRepository,
  RecipeInactiveIngredientsError,
} from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../src/modules/inventory/repository";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-03: repositorio Prisma de platos contra un PostgreSQL real
 * (docs/TESTS.md). Corre en el CI (PostgreSQL 18 con las migraciones) y se
 * omite sola sin BD alcanzable. Cubre la receta, el costo con el precio
 * vigente de la vista `v_ingredient_current_cost` y la transacción del
 * reemplazo de receta.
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

describe.skipIf(!dbReachable)("IT-DB-03: platos y recetas contra PostgreSQL real", () => {
  // Nombres únicos por corrida: la BD de pruebas puede traer datos de antes.
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];
  const dishIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;

  const unico = (base: string) => `${base} IT-DB ${RUN} ${randomUUID().slice(0, 6)}`;

  async function crearIngrediente(
    overrides: Record<string, unknown> = {},
    purchase: { quantity: string; unit: string; totalPrice: string } | null = {
      quantity: "5",
      unit: "KG",
      totalPrice: "47.50",
    },
  ): Promise<string> {
    const res = await request(app)
      .post("/api/v1/ingredients")
      .set(auth)
      .send({
        name: unico("Carne de res"),
        category: "Carnes",
        baseUnit: "G",
        defaultPurchaseUnit: "KG",
        wastePct: "10",
        ...overrides,
      })
      .expect(201);
    const id = res.body.id as string;
    ingredientIds.push(id);
    if (purchase !== null) {
      await request(app)
        .post(`/api/v1/ingredients/${id}/purchases`)
        .set(auth)
        .send({ purchasedAt: "2026-12-08", ...purchase })
        .expect(201);
    }
    return id;
  }

  async function crearPlato(salePrice = "7.50"): Promise<string> {
    const res = await request(app)
      .post("/api/v1/dishes")
      .set(auth)
      .send({ name: unico("Bistec"), category: "Platos fuertes", salePrice })
      .expect(201);
    const id = res.body.id as string;
    dishIds.push(id);
    return id;
  }

  function ponerReceta(dishId: string, lines: { ingredientId: string; quantity: string }[]) {
    return request(app)
      .put(`/api/v1/dishes/${dishId}/recipe`)
      .set(auth)
      .send({ lines: lines.map((line) => ({ ...line, unit: "G" })) });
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
    const email = `it-db-dishes-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB platos ${RUN}`,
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
      // Orden inverso a las FK RESTRICT: recetas, platos, movimientos, compras, ingredientes y usuario.
      await client.recipeItem.deleteMany({ where: { dishId: { in: dishIds } } });
      await client.dish.deleteMany({ where: { id: { in: dishIds } } });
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

  it("AC-S1-05 guarda la receta y calcula el costo con el precio vigente de la vista", async () => {
    const carne = await crearIngrediente();
    const id = await crearPlato("7.50");
    const res = await ponerReceta(id, [{ ingredientId: carne, quantity: "250" }]).expect(200);

    expect(res.body).toMatchObject({
      costStatus: "COMPLETO",
      cost: "2.64",
      grossProfit: "4.86",
      margin: "64.8",
    });
    expect(res.body.lines[0]).toMatchObject({
      unitCost: "0.0095",
      netQuantity: "250.000",
      lineCost: "2.64",
    });

    // La cantidad quedó guardada con los 3 decimales de numeric(12,3).
    const item = await client.recipeItem.findFirst({ where: { dishId: id } });
    expect(item?.netQuantityBase.toFixed(3)).toBe("250.000");
    // BR-14: el costo no se guarda; el plato solo tiene su precio.
    const dish = await client.dish.findUniqueOrThrow({ where: { id } });
    expect(dish.salePrice.toFixed(2)).toBe("7.50");
  });

  it("BR-06 el costo vigente es el de la compra más reciente por fecha y luego por registro", async () => {
    const carne = await crearIngrediente({}, null);
    const id = await crearPlato();
    await ponerReceta(id, [{ ingredientId: carne, quantity: "100" }]).expect(200);
    const sinPrecio = await request(app).get(`/api/v1/dishes/${id}`).set(auth).expect(200);
    expect(sinPrecio.body).toMatchObject({ costStatus: "INCOMPLETO", cost: null });
    expect(sinPrecio.body.missing).toHaveLength(1);

    const compra = (purchasedAt: string, totalPrice: string) =>
      request(app)
        .post(`/api/v1/ingredients/${carne}/purchases`)
        .set(auth)
        .send({ purchasedAt, quantity: "1", unit: "KG", totalPrice })
        .expect(201);
    await compra("2026-12-10", "10.00"); // $0.01/g, la más reciente
    await compra("2026-12-01", "50.00"); // anterior: no cambia el vigente

    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(auth).expect(200);
    // 100 g × $0.01/g con 10 % de merma = $1.11
    expect(detail.body).toMatchObject({ costStatus: "COMPLETO", cost: "1.11", missing: [] });
  });

  it("la transacción del PUT no deja una receta a medias si una línea falla", async () => {
    const carne = await crearIngrediente();
    const cebolla = await crearIngrediente({ name: unico("Cebolla"), wastePct: "12" });
    const id = await crearPlato();
    await ponerReceta(id, [{ ingredientId: carne, quantity: "250" }]).expect(200);

    // Se salta el servicio a propósito: una FK inexistente revienta la segunda
    // línea, y la transacción deshace también el borrado de la receta anterior.
    const repo = createPrismaDishRepository(() => client);
    await expect(
      repo.replaceRecipe(id, [
        { ingredientId: cebolla, netQuantityBase: "60.000" },
        { ingredientId: randomUUID(), netQuantityBase: "10.000" },
      ]),
    ).rejects.toThrow();

    const items = await client.recipeItem.findMany({ where: { dishId: id } });
    expect(items).toHaveLength(1);
    expect(items[0]?.ingredientId).toBe(carne);

    // Con líneas válidas sí reemplaza por completo.
    const ok = await ponerReceta(id, [{ ingredientId: cebolla, quantity: "60" }]).expect(200);
    expect(ok.body.lines).toHaveLength(1);
    expect(await client.recipeItem.count({ where: { dishId: id } })).toBe(1);
  });

  it("refs #7 BR-45 la transacción revalida los ingredientes y no toca la receta anterior", async () => {
    const carne = await crearIngrediente();
    const cebolla = await crearIngrediente({ name: unico("Cebolla") });
    const id = await crearPlato();
    await ponerReceta(id, [{ ingredientId: carne, quantity: "250" }]).expect(200);

    // El ingrediente se desactiva después de que el servicio lo validó.
    await client.ingredient.update({ where: { id: cebolla }, data: { active: false } });
    const repo = createPrismaDishRepository(() => client);
    await expect(
      repo.replaceRecipe(id, [{ ingredientId: cebolla, netQuantityBase: "60.000" }]),
    ).rejects.toBeInstanceOf(RecipeInactiveIngredientsError);

    const items = await client.recipeItem.findMany({ where: { dishId: id } });
    expect(items.map((item) => item.ingredientId)).toEqual([carne]);
  });

  it("BR-45 el repositorio responde 404 si el plato no existe y no deja líneas huérfanas", async () => {
    const carne = await crearIngrediente();
    const res = await ponerReceta(randomUUID(), [{ ingredientId: carne, quantity: "10" }]);
    expect(res.status).toBe(404);
    expect(await client.recipeItem.count({ where: { ingredientId: carne } })).toBe(0);
  });

  it("BR-45 un ingrediente desactivado no entra en la receta (409) y el nombre repetido responde 409", async () => {
    const carne = await crearIngrediente();
    await request(app)
      .patch(`/api/v1/ingredients/${carne}`)
      .set(auth)
      .send({ active: false })
      .expect(200);
    const id = await crearPlato();
    await ponerReceta(id, [{ ingredientId: carne, quantity: "10" }]).expect(409);

    const dish = await client.dish.findUniqueOrThrow({ where: { id } });
    await request(app)
      .post("/api/v1/dishes")
      .set(auth)
      .send({ name: dish.name, category: "Otros", salePrice: "5" })
      .expect(409);
  });

  it("BR-15 la compra informa los platos activos que usan el ingrediente", async () => {
    const carne = await crearIngrediente();
    const activo = await crearPlato();
    await ponerReceta(activo, [{ ingredientId: carne, quantity: "250" }]).expect(200);
    await request(app)
      .patch(`/api/v1/dishes/${activo}`)
      .set(auth)
      .send({ active: true })
      .expect(200);
    const inactivo = await crearPlato();
    await ponerReceta(inactivo, [{ ingredientId: carne, quantity: "100" }]).expect(200);

    const res = await request(app)
      .post(`/api/v1/ingredients/${carne}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-10", quantity: "5", unit: "KG", totalPrice: "60.00" })
      .expect(201);
    expect(res.body.affectedDishes).toEqual([
      expect.objectContaining({ id: activo, costStatus: "COMPLETO", cost: "3.33" }),
    ]);

    const merma = await request(app)
      .patch(`/api/v1/ingredients/${carne}`)
      .set(auth)
      .send({ wastePct: "20" })
      .expect(200);
    expect(merma.body.affectedDishes).toEqual([
      expect.objectContaining({ id: activo, cost: "3.75" }),
    ]);
  });

  it("O1 el detalle y la lista responden en menos de 300 ms con una receta de 15 ingredientes", async () => {
    const lines: { ingredientId: string; quantity: string }[] = [];
    for (let i = 0; i < 15; i++) {
      lines.push({ ingredientId: await crearIngrediente(), quantity: "40" });
    }
    const id = await crearPlato();
    await ponerReceta(id, lines).expect(200);

    const start = performance.now();
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(auth).expect(200);
    const elapsed = performance.now() - start;
    expect(detail.body.lines).toHaveLength(15);
    expect(elapsed).toBeLessThan(300);

    const list = await request(app)
      .get("/api/v1/dishes?sort=margin:desc&pageSize=100")
      .set(auth)
      .expect(200);
    expect(list.body.data.length).toBeGreaterThan(0);
  });
});
