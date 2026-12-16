import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { createPrismaAlertRepository } from "../src/modules/alerts/repository";
import { createPrismaDishRepository } from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaOrderRepository } from "../src/modules/orders/repository";
import { createPrismaReportRepository } from "../src/modules/reports/repository";
import { dashboard } from "../src/modules/reports/service";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import {
  DEMO_DISHES,
  DEMO_EMPLOYEES,
  DEMO_FIXED_EXPENSES,
  DEMO_INGREDIENTS,
} from "../src/seed/demo-data";
import { bootstrapDatabase, seedDemoOnDatabase } from "../src/seed/run";
import { expectCoherentDemo } from "./helpers/seed-checks";

/**
 * IT-DB-04: la semilla de la demo contra un PostgreSQL real (docs/TESTS.md).
 * En el CI hay un PostgreSQL 18 con las migraciones aplicadas; sin BD
 * alcanzable la suite se omite sola. Como la semilla usa nombres fijos
 * ("Cebolla blanca", "Patatas bravas"…), la suite también se omite si la
 * base ya tiene datos de la demo: nunca los borra ni los pisa. Al terminar
 * limpia lo que sembró.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";
// La semilla ahora también toma órdenes, pasa a cocina y factura ~80 ventas por la API de servicios.
const SEED_TIMEOUT_MS = 300_000;

async function probeDatabase(url: string): Promise<{ reachable: boolean; hasDemo: boolean }> {
  try {
    const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    try {
      const probe = (async () => {
        const found = await client.ingredient.count({
          where: { name: { in: DEMO_INGREDIENTS.map((i) => i.name) } },
        });
        const dishes = await client.dish.count({
          where: { name: { in: DEMO_DISHES.map((d) => d.name) } },
        });
        return { reachable: true, hasDemo: found + dishes > 0 };
      })().catch(() => ({ reachable: false, hasDemo: false }));
      const timeout = new Promise<{ reachable: boolean; hasDemo: boolean }>((resolve) => {
        setTimeout(() => resolve({ reachable: false, hasDemo: false }), 5_000).unref();
      });
      return await Promise.race([probe, timeout]);
    } finally {
      await client.$disconnect();
    }
  } catch {
    return { reachable: false, hasDemo: false };
  }
}

const status =
  DATABASE_URL === "" ? { reachable: false, hasDemo: false } : await probeDatabase(DATABASE_URL);

describe.skipIf(!status.reachable || status.hasDemo)(
  "IT-DB-04: semilla de la demo contra PostgreSQL real",
  () => {
    const RUN = randomUUID().slice(0, 8);
    const env = {
      SEED_ADMIN_EMAIL: `seed-admin-${RUN}@demo.local`,
      SEED_ADMIN_PASSWORD: "AdminPropia-8472",
      SEED_INVENTARIO_EMAIL: `seed-inv-${RUN}@demo.local`,
      SEED_INVENTARIO_PASSWORD: "InvPropia-8472",
      SEED_RRHH_EMAIL: `seed-rrhh-${RUN}@demo.local`,
      SEED_RRHH_PASSWORD: "RrhhPropia-8472",
      ALERT_EMAIL_TO: "admin@demo.local",
    };
    let client: PrismaClient;
    const noLog = () => undefined;

    beforeAll(() => {
      client = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
    });

    afterAll(async () => {
      if (client === undefined) return;
      try {
        const ingredients = { name: { in: DEMO_INGREDIENTS.map((i) => i.name) } };
        const employees = { fullName: { in: DEMO_EMPLOYEES.map((e) => e.fullName) } };
        const demoDishes = { name: { in: DEMO_DISHES.map((d) => d.name) } };
        // Ventas de la demo: facturas, órdenes y sus salidas de inventario (RESTRICT hacia platos y usuarios).
        await client.inventoryMovement.deleteMany({ where: { ingredient: ingredients } });
        await client.invoiceLine.deleteMany({ where: { dish: demoDishes } });
        await client.invoice.deleteMany({ where: { createdBy: { email: env.SEED_ADMIN_EMAIL } } });
        await client.orderLine.deleteMany({ where: { dish: demoDishes } });
        await client.order.deleteMany({ where: { createdBy: { email: env.SEED_ADMIN_EMAIL } } });
        // Las alertas iniciales (BR-22, BR-23) apuntan a platos e ingredientes (RESTRICT).
        await client.alert.deleteMany({
          where: {
            OR: [
              { dish: { name: { in: DEMO_DISHES.map((d) => d.name) } } },
              { ingredient: ingredients },
            ],
          },
        });
        await client.recipeItem.deleteMany({
          where: { dish: { name: { in: DEMO_DISHES.map((d) => d.name) } } },
        });
        await client.dish.deleteMany({ where: { name: { in: DEMO_DISHES.map((d) => d.name) } } });
        await client.inventoryMovement.deleteMany({ where: { ingredient: ingredients } });
        await client.purchase.deleteMany({ where: { ingredient: ingredients } });
        await client.ingredient.deleteMany({ where: ingredients });
        await client.workLog.deleteMany({ where: { employee: employees } });
        await client.employee.deleteMany({ where: employees });
        await client.fixedExpense.deleteMany({
          where: { description: { in: DEMO_FIXED_EXPENSES.map((e) => e.description) } },
        });
        await client.user.deleteMany({
          where: {
            email: { in: [env.SEED_ADMIN_EMAIL, env.SEED_INVENTARIO_EMAIL, env.SEED_RRHH_EMAIL] },
          },
        });
      } finally {
        await client.$disconnect();
      }
    });

    it(
      "siembra la demo, es idempotente y coherente (BR-05, BR-09, BR-20, BR-46)",
      async () => {
        const first = await seedDemoOnDatabase(() => client, env, noLog);
        expect(first.users).toBe(3);
        expect(first.ingredients).toBe(DEMO_INGREDIENTS.length);
        expect(first.dishes).toBe(DEMO_DISHES.length);
        expect(first.employees).toBe(DEMO_EMPLOYEES.length);
        expect(first.fixedExpenses).toBe(DEMO_FIXED_EXPENSES.length);

        const count = async () => ({
          ingredients: await client.ingredient.count({
            where: { name: { in: DEMO_INGREDIENTS.map((i) => i.name) } },
          }),
          purchases: await client.purchase.count({
            where: { createdBy: { email: env.SEED_ADMIN_EMAIL } },
          }),
          movements: await client.inventoryMovement.count({
            where: { createdBy: { email: env.SEED_ADMIN_EMAIL }, type: "ENTRADA" },
          }),
          salidas: await client.inventoryMovement.count({
            where: { createdBy: { email: env.SEED_ADMIN_EMAIL }, type: "SALIDA_PREPARACION" },
          }),
          dishes: await client.dish.count({
            where: { name: { in: DEMO_DISHES.map((d) => d.name) } },
          }),
          recipeItems: await client.recipeItem.count({
            where: { dish: { name: { in: DEMO_DISHES.map((d) => d.name) } } },
          }),
          employees: await client.employee.count({
            where: { fullName: { in: DEMO_EMPLOYEES.map((e) => e.fullName) } },
          }),
          workLogs: await client.workLog.count({
            where: { employee: { fullName: { in: DEMO_EMPLOYEES.map((e) => e.fullName) } } },
          }),
          // Ventas de la demo (solo se siembran en una base sin órdenes): reejecutar no las duplica.
          orders: await client.order.count({
            where: { createdBy: { email: env.SEED_ADMIN_EMAIL } },
          }),
          invoices: await client.invoice.count({
            where: { createdBy: { email: env.SEED_ADMIN_EMAIL } },
          }),
          expenses: await client.fixedExpense.count({
            where: { description: { in: DEMO_FIXED_EXPENSES.map((e) => e.description) } },
          }),
          // BR-24: reejecutar la semilla no duplica las alertas activas.
          alerts: await client.alert.count({
            where: {
              status: "ACTIVA",
              OR: [
                { dish: { name: { in: DEMO_DISHES.map((d) => d.name) } } },
                { ingredient: { name: { in: DEMO_INGREDIENTS.map((i) => i.name) } } },
              ],
            },
          }),
        });
        const afterFirst = await count();
        expect(afterFirst.purchases).toBe(first.purchases);
        // Cada compra deja su ENTRADA (BR-20).
        expect(afterFirst.movements).toBe(first.purchases);
        // Si hay ventas sembradas, todas se facturaron (salvo las 2 abiertas de hoy) y cada línea salió de inventario.
        if (afterFirst.orders > 0) {
          expect(afterFirst.invoices).toBeGreaterThan(0);
          expect(afterFirst.salidas).toBeGreaterThan(0);
        }
        // BR-22, BR-23: la demo arranca con alertas (pulpo en su mínimo, tinta sin compras y dos platos bajo margen).
        expect(afterFirst.alerts).toBeGreaterThan(0);

        const second = await seedDemoOnDatabase(() => client, env, noLog);
        expect(second).toEqual({
          users: 0,
          ingredients: 0,
          purchases: 0,
          dishes: 0,
          employees: 0,
          workLogs: 0,
          fixedExpenses: 0,
        });
        expect(await count()).toEqual(afterFirst);

        // AC-S4-08: el dashboard del mes en curso carga en menos de 2 s con la semilla completa.
        if (afterFirst.orders > 0) {
          const settings = createPrismaSettingsRepository(() => client, env.ALERT_EMAIL_TO);
          const reportDeps = {
            reports: createPrismaReportRepository(() => client),
            employees: createPrismaEmployeeRepository(() => client),
            fixedExpenses: createPrismaFixedExpenseRepository(() => client),
            settings,
            orders: createPrismaOrderRepository(() => client),
            alerts: createPrismaAlertRepository(() => client),
            clock: () => new Date(),
          };
          const started = performance.now();
          const data = await dashboard(reportDeps);
          const elapsed = performance.now() - started;
          console.info(`AC-S4-08: dashboard con la semilla en ${elapsed.toFixed(0)} ms`);
          expect(elapsed).toBeLessThan(2000);
          expect(data.sales.invoices).toBeGreaterThan(0);
          expect(data.alerts.active).toBeGreaterThan(0);
        }

        await expectCoherentDemo({
          ingredients: createPrismaIngredientRepository(() => client),
          dishes: createPrismaDishRepository(() => client),
          settings: createPrismaSettingsRepository(() => client, env.ALERT_EMAIL_TO),
        });
      },
      SEED_TIMEOUT_MS,
    );

    it("el arranque del contenedor con SEED_DEMO=false solo asegura el administrador", async () => {
      const logs: string[] = [];
      await bootstrapDatabase(
        () => client,
        { ...env, SEED_DEMO: "false" },
        (m) => logs.push(m),
      );
      expect(logs.join(" ")).toMatch(/ya existe/);
    });
  },
);
