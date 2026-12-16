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
import { createPrismaAlertRepository } from "../src/modules/alerts/repository";
import { flushAlertEmails } from "../src/modules/alerts/service";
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
import { createRecordingNotifier } from "./helpers/memory-alerts";

/**
 * IT-DB-09: alertas contra un PostgreSQL real (docs/TESTS.md). En el CI hay un
 * PostgreSQL 18 con las migraciones aplicadas (AC-INF-02); sin BD alcanzable la
 * suite se omite sola. Cubre lo que la memoria no puede probar: los índices
 * únicos parciales `alerts_active_type_ingredient_key` y
 * `alerts_active_type_dish_key` frente a activaciones simultáneas (BR-24,
 * AC-S2-05), el `CHECK` de coherencia del objeto y el correo una sola vez
 * (BR-25, AC-S2-06).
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

describe.skipIf(!dbReachable)("IT-DB-09: alertas contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];
  const dishIds: string[] = [];
  const notifier = createRecordingNotifier();

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;
  let previousEmail: string | undefined;

  const alerts = () => createPrismaAlertRepository(() => client);

  async function crearIngrediente(minStock = "0"): Promise<string> {
    const row = await client.ingredient.create({
      data: {
        name: `Camarón IT-DB ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Mariscos",
        baseUnit: "G",
        defaultPurchaseUnit: "KG",
        minStock,
      },
    });
    ingredientIds.push(row.id);
    return row.id;
  }

  async function crearPlato(): Promise<string> {
    const row = await client.dish.create({
      data: {
        name: `Plato IT-DB ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Pruebas",
        salePrice: "7.50",
        active: true,
      },
    });
    dishIds.push(row.id);
    return row.id;
  }

  const activas = (where: Record<string, unknown>) =>
    client.alert.count({ where: { status: "ACTIVA", ...where } });

  beforeAll(async () => {
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
    const env = parseEnv({ ...fakeEnv(), DATABASE_URL });
    const settings = createPrismaSettingsRepository(() => client, env.smtp.alertEmailTo);
    // La fila única de configuración puede traer otro destino: se restaura al terminar.
    previousEmail = (await settings.get()).alertEmailTo;
    await settings.update({ alertEmailTo: "admin@demo.local" });
    const deps: AppDeps = {
      users: createPrismaUserRepository(() => client),
      settings,
      ingredients: createPrismaIngredientRepository(() => client),
      dishes: createPrismaDishRepository(() => client),
      inventory: createPrismaInventoryRepository(() => client),
      employees: createPrismaEmployeeRepository(() => client),
      fixedExpenses: createPrismaFixedExpenseRepository(() => client),
      clock: systemClock,
      alerts: alerts(),
      alertNotifier: notifier,
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-alr-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB alertas ${RUN}`,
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
      await client.alert.deleteMany({
        where: { OR: [{ ingredientId: { in: ingredientIds } }, { dishId: { in: dishIds } }] },
      });
      await client.dish.deleteMany({ where: { id: { in: dishIds } } });
      if (ingredientIds.length > 0) {
        await client.inventoryMovement.deleteMany({
          where: { ingredientId: { in: ingredientIds } },
        });
        await client.purchase.deleteMany({ where: { ingredientId: { in: ingredientIds } } });
        await client.ingredient.deleteMany({ where: { id: { in: ingredientIds } } });
      }
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
      if (previousEmail !== undefined) {
        await createPrismaSettingsRepository(() => client, previousEmail).update({
          alertEmailTo: previousEmail,
        });
      }
    } finally {
      await client.$disconnect();
    }
  });

  const nueva = (type: "STOCK_BAJO" | "MARGEN_BAJO", targetId: string) => ({
    type,
    targetId,
    message: "Alerta de prueba IT-DB",
    observedValue: "12.345678",
    threshold: "30.000000",
    triggeredAt: new Date(),
  });

  it("BR-24 el índice único parcial rechaza una segunda alerta activa del mismo ingrediente y tipo", async () => {
    const id = await crearIngrediente();
    const repo = alerts();

    const primera = await repo.createActive(nueva("STOCK_BAJO", id));
    expect(primera).toMatchObject({ status: "ACTIVA", ingredientId: id, dishId: null });
    expect(await repo.createActive(nueva("STOCK_BAJO", id))).toBeNull();
    expect(await activas({ ingredientId: id })).toBe(1);

    // Resuelta, deja de contar: el historial conserva la anterior y cabe otra activa.
    expect(await repo.resolve(primera?.id ?? "", new Date())).toMatchObject({ status: "RESUELTA" });
    expect(await repo.resolve(primera?.id ?? "", new Date())).toBeNull();
    const segunda = await repo.createActive(nueva("STOCK_BAJO", id));
    expect(segunda).not.toBeNull();
    expect(await client.alert.count({ where: { ingredientId: id } })).toBe(2);
    expect(await activas({ ingredientId: id })).toBe(1);
  });

  it("BR-24 también para un plato (índice de margen) y sin mezclar objetos distintos", async () => {
    const plato = await crearPlato();
    const otro = await crearPlato();
    const repo = alerts();

    expect(await repo.createActive(nueva("MARGEN_BAJO", plato))).not.toBeNull();
    expect(await repo.createActive(nueva("MARGEN_BAJO", plato))).toBeNull();
    // Otro plato sí puede tener su propia alerta activa.
    expect(await repo.createActive(nueva("MARGEN_BAJO", otro))).not.toBeNull();
    expect(await activas({ dishId: plato })).toBe(1);
  });

  it("BR-24 con 12 activaciones simultáneas del mismo objeto solo una gana", async () => {
    const id = await crearIngrediente();
    const repo = alerts();

    const results = await Promise.all(
      Array.from({ length: 12 }, () => repo.createActive(nueva("STOCK_BAJO", id))),
    );

    expect(results.filter((alert) => alert !== null)).toHaveLength(1);
    expect(await activas({ ingredientId: id })).toBe(1);
  });

  it("el CHECK de coherencia rechaza una alerta con el objeto equivocado", async () => {
    const plato = await crearPlato();
    await expect(
      client.alert.create({
        data: {
          type: "STOCK_BAJO",
          dishId: plato,
          message: "Incoherente",
          observedValue: "1",
          threshold: "1",
        },
      }),
    ).rejects.toThrow();
  });

  it("AC-S2-05 y AC-S2-06 con movimientos simultáneos hay una sola alerta y un solo correo", async () => {
    const id = await crearIngrediente("500");
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "5", unit: "KG", totalPrice: "50.00" })
      .expect(201);
    const antes = notifier.sent.filter((mail) =>
      mail.alerts.some((alert) => alert.ingredientId === id),
    ).length;
    expect(antes).toBe(0);

    // 8 mermas de 600 g sobre 5000 g: las que caben cruzan el mínimo a la vez.
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post("/api/v1/inventory/movements")
          .set(auth)
          .send({ ingredientId: id, type: "SALIDA_MERMA", quantity: "600" }),
      ),
    );
    expect(responses.every((res) => res.status === 201)).toBe(true);

    await flushAlertEmails();
    expect(await activas({ ingredientId: id })).toBe(1);
    expect(await client.alert.count({ where: { ingredientId: id } })).toBe(1);
    expect(
      notifier.sent.filter((mail) => mail.alerts.some((alert) => alert.ingredientId === id)),
    ).toHaveLength(1);
    const guardada = await client.alert.findFirstOrThrow({ where: { ingredientId: id } });
    expect(guardada.emailSent).toBe(true);
    // Exactamente una de las respuestas informa la alerta activada.
    const informadas = responses.flatMap((res) => res.body.alertsTriggered as unknown[]);
    expect(informadas).toHaveLength(1);

    // Y se ve en la API con el contador coincidente.
    const lista = await request(app).get("/api/v1/alerts?status=ACTIVA&type=STOCK_BAJO").set(auth);
    expect(lista.status).toBe(200);
    expect(
      lista.body.data.filter((a: { ingredientId: string }) => a.ingredientId === id),
    ).toHaveLength(1);
    // El contador es global y otras suites de BD crean y resuelven alertas en
    // paralelo: comparar totales sería inestable. Basta con que cuente la nuestra.
    const total = await request(app).get("/api/v1/alerts/count").set(auth).expect(200);
    expect(total.body.active).toBeGreaterThanOrEqual(1);
  });

  it("BR-02 el valor observado y el umbral se guardan con 6 decimales exactos", async () => {
    const id = await crearIngrediente();
    const creada = await alerts().createActive(nueva("STOCK_BAJO", id));
    expect(creada).toMatchObject({ observedValue: "12.345678", threshold: "30" });
  });
});
