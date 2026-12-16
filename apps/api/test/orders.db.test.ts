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
import { flushAlertEmails } from "../src/modules/alerts/service";
import { hashPassword } from "../src/modules/auth/password";
import { createPrismaDishRepository } from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../src/modules/inventory/repository";
import { createPrismaOrderRepository } from "../src/modules/orders/repository";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-08: órdenes, cocina y facturas contra un PostgreSQL real
 * (docs/TESTS.md). En el CI hay un PostgreSQL 18 con las migraciones
 * aplicadas (AC-INF-02); sin BD alcanzable la suite se omite sola. Cubre lo
 * que la memoria no puede probar: que la línea pasa a EN_COCINA en la
 * **misma transacción** que su SALIDA_PREPARACION (AC-S4-03), el rechazo
 * BR-21b sin cambios parciales, los envíos simultáneos (bloqueo de
 * ingredientes y de la orden), los CHECK de las líneas congeladas y de la
 * pérdida, y el índice único parcial de la factura emitida.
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

describe.skipIf(!dbReachable)("IT-DB-08: órdenes y facturas contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];
  const dishIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;

  /** Ingrediente nuevo (base G, sin merma) con `grams` gramos a $0.01/g. */
  async function ingrediente(grams: number): Promise<string> {
    const created = await request(app)
      .post("/api/v1/ingredients")
      .set(auth)
      .send({
        name: `Arroz IT-DB-08 ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Secos",
        baseUnit: "G",
        defaultPurchaseUnit: "G",
      })
      .expect(201);
    const id = created.body.id as string;
    ingredientIds.push(id);
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: String(grams),
        unit: "G",
        totalPrice: (grams / 100).toFixed(2),
      })
      .expect(201);
    return id;
  }

  /** Plato activo con la receta indicada (gramos por porción). */
  async function plato(lines: { ingredientId: string; quantity: string }[], salePrice = "4.00") {
    const created = await request(app)
      .post("/api/v1/dishes")
      .set(auth)
      .send({
        name: `Plato IT-DB-08 ${RUN} ${randomUUID().slice(0, 6)}`,
        category: "Prueba",
        salePrice,
      })
      .expect(201);
    const id = created.body.id as string;
    dishIds.push(id);
    await request(app)
      .put(`/api/v1/dishes/${id}/recipe`)
      .set(auth)
      .send({ lines: lines.map((line) => ({ ...line, unit: "G" })) })
      .expect(200);
    await request(app).patch(`/api/v1/dishes/${id}`).set(auth).send({ active: true }).expect(200);
    return id;
  }

  async function orden(lines: { dishId: string; portions: number }[]) {
    const res = await request(app)
      .post("/api/v1/orders")
      .set(auth)
      .send({ tableLabel: `IT-DB-08 ${RUN}`, lines })
      .expect(201);
    return res.body as { number: number; lines: { id: string }[] };
  }

  const stock = async (ingredientId: string) =>
    (
      await client.inventoryMovement.aggregate({
        where: { ingredientId },
        _sum: { quantityBase: true },
      })
    )._sum.quantityBase?.toString();

  const salidas = (ingredientId: string) =>
    client.inventoryMovement.count({ where: { ingredientId, type: "SALIDA_PREPARACION" } });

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
      orders: createPrismaOrderRepository(() => client),
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-ord-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB órdenes ${RUN}`,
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
      // El paso a cocina puede activar alertas de stock cuyo correo sale en
      // segundo plano y marca `emailSent`: se espera antes de borrar nada.
      await flushAlertEmails();
      if (userId !== undefined) {
        const orders = await client.order.findMany({
          where: { createdById: userId },
          select: { number: true },
        });
        const numbers = orders.map((order) => order.number);
        await client.invoiceLine.deleteMany({
          where: { invoice: { orderNumber: { in: numbers } } },
        });
        await client.invoice.deleteMany({ where: { orderNumber: { in: numbers } } });
        await client.inventoryMovement.deleteMany({
          where: { ingredientId: { in: ingredientIds } },
        });
        await client.orderLine.deleteMany({ where: { orderNumber: { in: numbers } } });
        await client.order.deleteMany({ where: { number: { in: numbers } } });
      }
      // Las alertas (BR-22, BR-23) que activaron los pasos a cocina de esta suite
      // sobre sus propios ingredientes y platos (la semilla solo evalúa la demo).
      await client.alert.deleteMany({
        where: { OR: [{ ingredientId: { in: ingredientIds } }, { dishId: { in: dishIds } }] },
      });
      await client.recipeItem.deleteMany({ where: { dishId: { in: dishIds } } });
      await client.dish.deleteMany({ where: { id: { in: dishIds } } });
      await client.purchase.deleteMany({ where: { ingredientId: { in: ingredientIds } } });
      await client.ingredient.deleteMany({ where: { id: { in: ingredientIds } } });
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
    } finally {
      await client.$disconnect();
    }
  });

  it("AC-S4-03 BR-21 BR-35 la línea pasa a EN_COCINA con sus valores congelados y su SALIDA_PREPARACION en la BD", async () => {
    const arroz = await ingrediente(1000);
    const dish = await plato([{ ingredientId: arroz, quantity: "150" }], "4.00");
    const order = await orden([{ dishId: dish, portions: 2 }]);
    const lineId = order.lines[0]?.id as string;

    const res = await request(app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(auth)
      .send({});
    expect(res.status).toBe(200);

    const line = await client.orderLine.findUniqueOrThrow({ where: { id: lineId } });
    expect(line.status).toBe("EN_COCINA");
    expect(line.unitPrice?.toString()).toBe("4");
    // 150 g × $0.01/g = $1.50 por porción, guardado con numeric(14,6).
    expect(line.unitCost?.toFixed(6)).toBe("1.500000");
    expect(line.sentToKitchenAt).not.toBeNull();
    const movement = await client.inventoryMovement.findFirstOrThrow({
      where: { ingredientId: arroz, type: "SALIDA_PREPARACION" },
    });
    expect(movement.orderLineId).toBe(lineId);
    expect(movement.quantityBase.toString()).toBe("-300");
    expect(await stock(arroz)).toBe("700");
  });

  it("AC-S2-08 BR-21b sin stock suficiente no cambia ninguna línea ni guarda movimientos", async () => {
    const sobra = await ingrediente(1000);
    const falta = await ingrediente(100);
    const a = await plato([{ ingredientId: sobra, quantity: "200" }]);
    const b = await plato([
      { ingredientId: sobra, quantity: "10" },
      { ingredientId: falta, quantity: "60" },
    ]);
    const order = await orden([
      { dishId: a, portions: 1 },
      { dishId: b, portions: 2 },
    ]);
    const res = await request(app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(auth)
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([
      expect.objectContaining({ rule: "BR-21b", required: "120.000", available: "100.000" }),
    ]);
    expect(await salidas(sobra)).toBe(0);
    expect(await salidas(falta)).toBe(0);
    const lines = await client.orderLine.findMany({ where: { orderNumber: order.number } });
    expect(lines.map((line) => line.status)).toEqual(["TOMADA", "TOMADA"]);
    expect(lines.every((line) => line.unitCost === null && line.sentToKitchenAt === null)).toBe(
      true,
    );
  });

  it("BR-21b envíos simultáneos de órdenes distintas sobre el mismo ingrediente nunca dejan el stock negativo", async () => {
    const arroz = await ingrediente(1000);
    const dish = await plato([{ ingredientId: arroz, quantity: "300" }]);
    const orders = await Promise.all(
      Array.from({ length: 6 }, () => orden([{ dishId: dish, portions: 1 }])),
    );
    const responses = await Promise.all(
      orders.map((order) =>
        request(app).post(`/api/v1/orders/${order.number}/send-to-kitchen`).set(auth).send({}),
      ),
    );
    expect(responses.map((res) => res.status).sort()).toEqual([200, 200, 200, 422, 422, 422]);
    expect(await stock(arroz)).toBe("100");
    expect(await salidas(arroz)).toBe(3);
    // Cada línea EN_COCINA tiene exactamente su salida y las rechazadas siguen TOMADA.
    const lines = await client.orderLine.findMany({
      where: { orderNumber: { in: orders.map((order) => order.number) } },
      include: { inventoryMovements: true },
    });
    for (const line of lines) {
      expect(line.inventoryMovements).toHaveLength(line.status === "EN_COCINA" ? 1 : 0);
    }
  });

  it("BR-21a enviar la misma orden dos veces a la vez descuenta el inventario una sola vez", async () => {
    const arroz = await ingrediente(1000);
    const dish = await plato([{ ingredientId: arroz, quantity: "100" }]);
    const order = await orden([{ dishId: dish, portions: 1 }]);
    const responses = await Promise.all(
      [1, 2, 3].map(() =>
        request(app).post(`/api/v1/orders/${order.number}/send-to-kitchen`).set(auth).send({}),
      ),
    );
    expect(responses.map((res) => res.status).sort()).toEqual([200, 422, 422]);
    for (const res of responses.filter((r) => r.status === 422)) {
      expect(res.body.error.details[0].rule).toBe("BR-21a");
    }
    expect(await salidas(arroz)).toBe(1);
    expect(await stock(arroz)).toBe("900");
  });

  it("AC-S4-01 AC-S4-05 BR-34 BR-37 factura con valores congelados y anulación a PERDIDA sin tocar el inventario", async () => {
    const arroz = await ingrediente(1000);
    const dish = await plato([{ ingredientId: arroz, quantity: "123.4" }], "3.35");
    const order = await orden([{ dishId: dish, portions: 3 }]);
    await request(app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(auth)
      .send({})
      .expect(200);

    const invoice = await request(app).post(`/api/v1/orders/${order.number}/invoice`).set(auth);
    expect(invoice.status).toBe(201);
    expect(invoice.body).toMatchObject({ subtotal: "10.05", status: "EMITIDA" });
    const stored = await client.invoice.findUniqueOrThrow({
      where: { number: invoice.body.number },
      include: { invoiceLines: true },
    });
    expect(stored.invoiceLines[0]?.unitCost.toFixed(6)).toBe("1.234000");
    expect(stored.invoiceLines[0]?.lineCost.toFixed(6)).toBe("3.702000");
    expect((await client.order.findUniqueOrThrow({ where: { number: order.number } })).status).toBe(
      "CERRADA",
    );

    // El índice único parcial: a lo sumo una factura EMITIDA por orden.
    await expect(
      client.invoice.create({
        data: {
          orderNumber: order.number,
          subtotal: "1",
          taxRatePct: "0",
          taxAmount: "0",
          total: "1",
          createdById: userId,
        },
      }),
    ).rejects.toThrow();

    const movements = await client.inventoryMovement.count({ where: { ingredientId: arroz } });
    const voided = await request(app)
      .post(`/api/v1/invoices/${invoice.body.number}/void`)
      .set(auth)
      .send({ reason: "Prueba IT-DB-08" });
    expect(voided.status).toBe(200);
    expect(voided.body.voidedAt).not.toBeNull();
    expect(await client.inventoryMovement.count({ where: { ingredientId: arroz } })).toBe(
      movements,
    );
    const line = await client.orderLine.findFirstOrThrow({ where: { orderNumber: order.number } });
    expect(line).toMatchObject({ status: "PERDIDA", lossReason: "FACTURA_ANULADA" });

    const twice = await request(app)
      .post(`/api/v1/invoices/${invoice.body.number}/void`)
      .set(auth)
      .send({ reason: "Otra vez" });
    expect(twice.status).toBe(422);

    // La pérdida cuenta por la fecha de paso a cocina (hoy, en la corrida).
    const losses = await request(app)
      .get("/api/v1/reports/losses?from=2000-01-01&to=2099-12-31")
      .set(auth);
    expect(losses.status).toBe(200);
    expect(losses.body.byDish).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ dishId: dish, portions: 3, cost: "3.70" }),
      ]),
    );
  });

  it("BR-21a el CHECK de la BD exige motivo en una línea PERDIDA", async () => {
    const arroz = await ingrediente(500);
    const dish = await plato([{ ingredientId: arroz, quantity: "50" }]);
    const order = await orden([{ dishId: dish, portions: 1 }]);
    await request(app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(auth)
      .send({})
      .expect(200);
    await expect(
      client.orderLine.update({
        where: { id: order.lines[0]?.id as string },
        data: { status: "PERDIDA" },
      }),
    ).rejects.toThrow();
    const lost = await request(app)
      .post(`/api/v1/orders/${order.number}/lines/${order.lines[0]?.id}/loss`)
      .set(auth)
      .send({ reason: "DEVOLUCION", note: "Llegó frío" });
    expect(lost.status).toBe(200);
    expect(lost.body.status).toBe("CERRADA");
  });
});
