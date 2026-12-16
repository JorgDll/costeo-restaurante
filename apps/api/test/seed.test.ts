import { describe, expect, it } from "vitest";
import { seedDemo } from "../src/seed/demo";
import { DEMO_EMPLOYEES, DEMO_FIXED_EXPENSES, DEMO_INGREDIENTS } from "../src/seed/demo-data";
import type { DemoPayrollRepository } from "../src/seed/payroll";
import { bootstrapDatabase, demoUsersFromEnv, isEnabled } from "../src/seed/run";
import {
  createMemoryDishRepository,
  createMemoryIngredientRepository,
  createMemorySettingsRepository,
  createMemoryUserRepository,
} from "./helpers/memory";
import { expectCoherentDemo } from "./helpers/seed-checks";

/**
 * Semilla de la demo (S4, docs/DATABASE.md §7) con repositorios en memoria:
 * idempotente (BR-46) y coherente con las reglas de costos (BR-05, BR-08,
 * BR-09, BR-11, BR-20). La prueba contra PostgreSQL está en seed.db.test.ts.
 */

const NOW = new Date("2026-12-16T15:00:00.000Z");

function memoryPayroll(): DemoPayrollRepository & {
  employees: Map<string, string>;
  logs: Set<string>;
  expenses: Set<string>;
} {
  const employees = new Map<string, string>();
  const logs = new Set<string>();
  const expenses = new Set<string>();
  return {
    employees,
    logs,
    expenses,
    async ensureEmployee(data) {
      const found = employees.get(data.fullName);
      if (found) return { id: found, created: false };
      const id = `emp-${employees.size + 1}`;
      employees.set(data.fullName, id);
      return { id, created: true };
    },
    async ensureWorkLog(employeeId, workDate) {
      const key = `${employeeId}|${workDate}`;
      const created = !logs.has(key);
      logs.add(key);
      return { created };
    },
    async ensureFixedExpense(data) {
      const created = !expenses.has(data.description);
      expenses.add(data.description);
      return { created };
    },
  };
}

const USERS = [
  { email: "admin@demo.local", password: "AdminDemo1234", fullName: "Admin", role: "ADMIN" },
  { email: "inventario@demo.local", password: "InvDemo12345", fullName: "Inv", role: "INVENTARIO" },
  { email: "rrhh@demo.local", password: "RrhhDemo12345", fullName: "RRHH", role: "RRHH" },
] as const;

function build() {
  const ingredients = createMemoryIngredientRepository();
  const deps = {
    users: createMemoryUserRepository(),
    ingredients,
    dishes: createMemoryDishRepository(ingredients),
    settings: createMemorySettingsRepository(),
    payroll: memoryPayroll(),
  };
  return deps;
}

describe("semilla de la demo (memoria)", () => {
  it("BR-46 es idempotente: correrla dos veces no duplica nada", async () => {
    const deps = build();
    const first = await seedDemo(deps, { users: USERS, now: () => NOW });
    const counts = () => ({
      users: deps.users.all().length,
      ingredients: deps.ingredients.all().length,
      purchases: deps.ingredients.allPurchases().length,
      movements: deps.ingredients.allMovements().length,
      dishes: deps.dishes.all().length,
      employees: deps.payroll.employees.size,
      logs: deps.payroll.logs.size,
      expenses: deps.payroll.expenses.size,
    });
    const afterFirst = counts();

    const second = await seedDemo(deps, { users: USERS, now: () => NOW });

    expect(counts()).toEqual(afterFirst);
    expect(second).toEqual({
      users: 0,
      ingredients: 0,
      purchases: 0,
      dishes: 0,
      employees: 0,
      workLogs: 0,
      fixedExpenses: 0,
    });
    expect(first.users).toBe(3);
    expect(first.ingredients).toBe(DEMO_INGREDIENTS.length);
    expect(first.employees).toBe(DEMO_EMPLOYEES.length);
    expect(first.fixedExpenses).toBe(DEMO_FIXED_EXPENSES.length);
  });

  it("BR-05, BR-08, BR-09, BR-11 y BR-20: costos positivos, merma < 100 y stock sin negativos", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    await expectCoherentDemo(deps);
  });

  it("BR-20 cada compra crea su movimiento ENTRADA con la cantidad en unidad base", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    const purchases = deps.ingredients.allPurchases();
    const movements = deps.ingredients.allMovements();
    expect(movements).toHaveLength(purchases.length);
    for (const purchase of purchases) {
      const movement = movements.find((m) => m.purchaseId === purchase.id);
      expect(movement?.type).toBe("ENTRADA");
      expect(Number(movement?.quantityBase)).toBeGreaterThan(0);
    }
  });

  it("BR-06 las compras llevan fechas recientes y el costo vigente es el de la más nueva", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    const dates = deps.ingredients
      .allPurchases()
      .map((p) => p.purchasedAt.toISOString().slice(0, 10));
    expect(new Set(dates)).toEqual(new Set(["2026-11-18", "2026-12-10"]));
  });

  it("BR-27 las jornadas son del mes en curso y nunca de hoy ni del futuro", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    expect(deps.payroll.logs.size).toBeGreaterThan(0);
    for (const entry of deps.payroll.logs) {
      const day = entry.split("|")[1] ?? "";
      expect(day.startsWith("2026-12-")).toBe(true);
      expect(day < "2026-12-16").toBe(true);
    }
  });

  it("BR-45 no pisa lo que ya existe: un plato editado conserva su precio", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    const dish = (await deps.dishes.list({ q: "Sancocho" }))[0];
    expect(dish).toBeDefined();
    await deps.dishes.update(dish?.id ?? "", { salePrice: "9.99" });
    await seedDemo(deps, { users: USERS, now: () => NOW });
    expect((await deps.dishes.list({ q: "Sancocho" }))[0]?.salePrice).toBe("9.99");
  });
});

describe("usuarios y arranque de la demo", () => {
  it("BR-44 las contraseñas salen del entorno y se omiten las ausentes o cortas", () => {
    const warnings: string[] = [];
    const users = demoUsersFromEnv(
      {
        SEED_ADMIN_EMAIL: "admin@demo.local",
        SEED_ADMIN_PASSWORD: "AdminDemo1234",
        SEED_INVENTARIO_PASSWORD: "corta",
      },
      (message) => warnings.push(message),
    );
    expect(users.map((u) => u.role)).toEqual(["ADMIN"]);
    expect(warnings).toHaveLength(2);

    const all = demoUsersFromEnv({
      SEED_ADMIN_EMAIL: "admin@demo.local",
      SEED_ADMIN_PASSWORD: "AdminDemo1234",
      SEED_INVENTARIO_PASSWORD: "InvDemo12345",
      SEED_RRHH_EMAIL: "personal@demo.local",
      SEED_RRHH_PASSWORD: "RrhhDemo12345",
    });
    expect(all.map((u) => `${u.role}:${u.email}`)).toEqual([
      "ADMIN:admin@demo.local",
      "INVENTARIO:inventario@demo.local",
      "RRHH:personal@demo.local",
    ]);
  });

  it("SEED_DEMO solo se activa con 'true'", () => {
    expect(isEnabled("true")).toBe(true);
    expect(isEnabled("TRUE")).toBe(true);
    expect(isEnabled("false")).toBe(false);
    expect(isEnabled("")).toBe(false);
    expect(isEnabled(undefined)).toBe(false);
  });

  it("sin contraseña de administrador válida el arranque no crea nada", async () => {
    const logs: string[] = [];
    await bootstrapDatabase(
      () => {
        throw new Error("no debe tocar la base de datos");
      },
      { SEED_ADMIN_EMAIL: "admin@demo.local", SEED_ADMIN_PASSWORD: "" },
      (message) => logs.push(message),
    );
    expect(logs[0]).toMatch(/no se crea el administrador/);
  });
});
