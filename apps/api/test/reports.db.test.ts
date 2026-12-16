import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import ExcelJS from "exceljs";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import type { AppDeps } from "../src/deps";
import { hashPassword } from "../src/modules/auth/password";
import { createPrismaDishRepository } from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../src/modules/inventory/repository";
import { createPrismaOrderRepository } from "../src/modules/orders/repository";
import { createPrismaReportRepository } from "../src/modules/reports/repository";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-10: costo operativo, rentabilidad y dashboard contra un PostgreSQL real
 * (docs/TESTS.md). Cuadra el costo operativo con `/payroll` y `/fixed-expenses`
 * sobre datos reales (AC-S3-04) y comprueba que las consultas de ventas y
 * compras de Prisma excluyen las facturas anuladas (AC-S4-06). Sin BD
 * alcanzable la suite se omite sola.
 *
 * Aislamiento: las ventas y compras de la prueba son de **marzo de 2019**
 * (el reloj de la app está fijado ahí), un mes que ninguna otra suite toca, así
 * los totales absolutos no dependen de lo que haya en la base. Lo que sí es
 * global (planilla y gastos fijos) se compara contra sus propios endpoints.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const MONTH = "2019-03";
const CLOCK = new Date("2019-03-20T18:00:00.000Z");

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

describe.skipIf(!dbReachable)("IT-DB-10: reportes contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const ingredientIds: string[] = [];
  const dishIds: string[] = [];
  const employeeIds: string[] = [];
  const expenseIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string | undefined;
  let dishName = "";

  const get = (path: string) => request(app).get(path).set(auth);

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
      clock: () => CLOCK,
      orders: createPrismaOrderRepository(() => client),
      reports: createPrismaReportRepository(() => client),
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-rep-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB reportes ${RUN}`,
        role: "ADMIN",
      },
    });
    userId = user.id;
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    auth = { Authorization: `Bearer ${login.body.token}` };

    // Arroz: 1 000 g a $0.01/g. Plato a $4.00 con 150 g por porción → costo $1.50.
    const ingredient = await request(app)
      .post("/api/v1/ingredients")
      .set(auth)
      .send({
        name: `Arroz IT-DB-10 ${RUN}`,
        category: "Secos",
        baseUnit: "G",
        defaultPurchaseUnit: "G",
      })
      .expect(201);
    const ingredientId = ingredient.body.id as string;
    ingredientIds.push(ingredientId);
    await request(app)
      .post(`/api/v1/ingredients/${ingredientId}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2019-03-10", quantity: "1000", unit: "G", totalPrice: "10.00" })
      .expect(201);
    dishName = `Plato IT-DB-10 ${RUN}`;
    const dish = await request(app)
      .post("/api/v1/dishes")
      .set(auth)
      .send({ name: dishName, category: "Prueba", salePrice: "4.00" })
      .expect(201);
    const dishId = dish.body.id as string;
    dishIds.push(dishId);
    await request(app)
      .put(`/api/v1/dishes/${dishId}/recipe`)
      .set(auth)
      .send({ lines: [{ ingredientId, quantity: "150", unit: "G" }] })
      .expect(200);
    await request(app)
      .patch(`/api/v1/dishes/${dishId}`)
      .set(auth)
      .send({ active: true })
      .expect(200);

    // Planilla y gasto fijo propios del mes de la prueba.
    const employee = await request(app)
      .post("/api/v1/employees")
      .set(auth)
      .send({
        fullName: `Empleado IT-DB-10 ${RUN}`,
        position: "Cocinero",
        payType: "FIJO",
        monthlySalary: "1200.00",
        hiredAt: "2018-01-01",
      })
      .expect(201);
    employeeIds.push(employee.body.id as string);
    const expense = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(auth)
      .send({
        category: "ALQUILER",
        description: `Local IT-DB-10 ${RUN}`,
        amount: "300.00",
        periodicity: "MENSUAL",
        startsOn: "2019-01-01",
      })
      .expect(201);
    expenseIds.push(expense.body.id as string);

    // Orden A: 2 porciones facturadas. B: 1 facturada y anulada. C: 1 perdida (NO_PAGO).
    const sell = async (portions: number) => {
      const order = (
        await request(app)
          .post("/api/v1/orders")
          .set(auth)
          .send({ tableLabel: `IT-DB-10 ${RUN}`, lines: [{ dishId, portions }] })
          .expect(201)
      ).body as { number: number; lines: { id: string }[] };
      await request(app)
        .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
        .set(auth)
        .send({})
        .expect(200);
      return order;
    };
    const invoiceOf = async (number: number) =>
      (await request(app).post(`/api/v1/orders/${number}/invoice`).set(auth).expect(201)).body as {
        number: number;
      };
    await invoiceOf((await sell(2)).number);
    const voided = await invoiceOf((await sell(1)).number);
    await request(app)
      .post(`/api/v1/invoices/${voided.number}/void`)
      .set(auth)
      .send({ reason: "Prueba IT-DB-10" })
      .expect(200);
    const lost = await sell(1);
    await request(app)
      .post(`/api/v1/orders/${lost.number}/lines/${lost.lines[0]?.id}/loss`)
      .set(auth)
      .send({ reason: "NO_PAGO" })
      .expect(200);
  });

  afterAll(async () => {
    if (client === undefined) return;
    try {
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
      await client.alert.deleteMany({
        where: { OR: [{ ingredientId: { in: ingredientIds } }, { dishId: { in: dishIds } }] },
      });
      await client.recipeItem.deleteMany({ where: { dishId: { in: dishIds } } });
      await client.dish.deleteMany({ where: { id: { in: dishIds } } });
      await client.purchase.deleteMany({ where: { ingredientId: { in: ingredientIds } } });
      await client.ingredient.deleteMany({ where: { id: { in: ingredientIds } } });
      await client.workLog.deleteMany({ where: { employeeId: { in: employeeIds } } });
      await client.employee.deleteMany({ where: { id: { in: employeeIds } } });
      await client.fixedExpense.deleteMany({ where: { id: { in: expenseIds } } });
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
    } finally {
      await client.$disconnect();
    }
  });

  it("AC-S3-04 BR-31 BR-32 el costo operativo cuadra con /payroll y /fixed-expenses sobre datos reales", async () => {
    const res = await get(`/api/v1/reports/operating-cost?month=${MONTH}`);
    expect(res.status).toBe(200);
    const payroll = (await get(`/api/v1/payroll?month=${MONTH}`)).body;
    const fixed = (await get(`/api/v1/fixed-expenses?month=${MONTH}`)).body;

    expect(res.body.payroll.total).toBe(payroll.total);
    expect(res.body.payroll.base).toBe(payroll.subtotal);
    expect(res.body.fixedExpenses).toBe(fixed.monthTotal);
    // Al menos lo propio de la prueba: 1 200.00 con cargas y 300.00 de gasto fijo.
    expect(Number(res.body.payroll.base)).toBeGreaterThanOrEqual(1200);
    expect(Number(res.body.fixedExpenses)).toBeGreaterThanOrEqual(300);
    // Ingredientes consumidos: 2 porciones facturadas × $1.50 (la anulada y la perdida son pérdidas, BR-32).
    expect(res.body.ingredients).toBe("3.00");
    const sum =
      Number(res.body.ingredients) +
      Number(res.body.payroll.total) +
      Number(res.body.fixedExpenses);
    expect(Number(res.body.total)).toBeCloseTo(sum, 2);
    expect(res.body.info).toEqual({
      purchasesInMonth: "10.00",
      salesWithoutTax: "8.00",
      losses: "3.00",
    });
  });

  it("AC-S4-06 BR-38 la rentabilidad excluye la factura anulada y trae el plato con su ganancia", async () => {
    const res = await get(`/api/v1/reports/profitability?from=${MONTH}-01&to=${MONTH}-31`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      invoices: 1,
      portions: 2,
      revenue: "8.00",
      cost: "3.00",
      profit: "5.00",
    });
    expect(res.body.dishes).toEqual([
      expect.objectContaining({
        name: dishName,
        portions: 2,
        revenue: "8.00",
        cost: "3.00",
        profit: "5.00",
        marginPct: "62.5",
      }),
    ]);
  });

  it("BR-38b el dashboard del mes trae las pérdidas por motivo y las series", async () => {
    const res = await get(`/api/v1/reports/dashboard?month=${MONTH}`);
    expect(res.status).toBe(200);
    expect(res.body.losses).toMatchObject({ portions: 2, total: "3.00" });
    expect(res.body.losses.byReason.map((r: { reason: string }) => r.reason).sort()).toEqual([
      "FACTURA_ANULADA",
      "NO_PAGO",
    ]);
    const day = res.body.series.salesByDay.find((d: { day: string }) => d.day === "2019-03-20");
    expect(day).toEqual({ day: "2019-03-20", revenue: "8.00", cost: "3.00", profit: "5.00" });
  });

  it("AC-S4-07 BR-40 el xlsx exportado trae el mismo total que el JSON", async () => {
    const json = (await get(`/api/v1/reports/profitability?from=${MONTH}-01&to=${MONTH}-31`)).body;
    const res = await get(
      `/api/v1/reports/profitability/export?format=xlsx&from=${MONTH}-01&to=${MONTH}-31`,
    )
      .buffer(true)
      .parse(((stream: NodeJS.ReadableStream, done: (e: Error | null, b: Buffer) => void) => {
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => done(null, Buffer.concat(chunks)));
      }) as never);
    expect(res.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    const rows = (book.getWorksheet("Rentabilidad")?.getSheetValues() ?? []).filter(
      Array.isArray,
    ) as unknown[][];
    const total = rows.find((row) => row[1] === "Total");
    expect(total?.[3]).toBe(Number(json.revenue));
    expect(total?.[5]).toBe(Number(json.profit));
  });

  it("AC-S4-08 el dashboard del mes en curso carga en menos de 2 s", async () => {
    const started = performance.now();
    const res = await get("/api/v1/reports/dashboard");
    const elapsed = performance.now() - started;
    expect(res.status).toBe(200);
    console.info(`AC-S4-08: dashboard en ${elapsed.toFixed(0)} ms`);
    expect(elapsed).toBeLessThan(2000);
  });
});
