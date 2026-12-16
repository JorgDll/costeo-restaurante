import { describe, expect, it } from "vitest";
import { EXAMPLE_SEED_PASSWORDS } from "../src/config/env";
import { seedDemo } from "../src/seed/demo";
import {
  DEMO_DISHES,
  DEMO_EMPLOYEES,
  DEMO_FIXED_EXPENSES,
  DEMO_INGREDIENTS,
} from "../src/seed/demo-data";
import type { DemoPayrollRepository } from "../src/seed/payroll";
import { bootstrapDatabase, demoUsersFromEnv, generatePassword, isEnabled } from "../src/seed/run";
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

  it("BR-27 las jornadas son del mes anterior y del mes en curso, y nunca de hoy ni del futuro", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    expect(deps.payroll.logs.size).toBeGreaterThan(0);
    for (const entry of deps.payroll.logs) {
      const day = entry.split("|")[1] ?? "";
      expect(day.startsWith("2026-11-") || day.startsWith("2026-12-")).toBe(true);
      expect(day < "2026-12-16").toBe(true);
    }
  });

  it("BR-45 no pisa lo que ya existe: un plato editado conserva su precio", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    const dish = (await deps.dishes.list({ q: "Patatas" }))[0];
    expect(dish).toBeDefined();
    await deps.dishes.update(dish?.id ?? "", { salePrice: "9.99" });
    await seedDemo(deps, { users: USERS, now: () => NOW });
    expect((await deps.dishes.list({ q: "Patatas" }))[0]?.salePrice).toBe("9.99");
  });
});

describe("semilla reanudable tras un fallo a medias (#9)", () => {
  it("BR-46 si falla entre dos compras de un ingrediente, la segunda corrida completa las que faltan", async () => {
    const clean = build();
    await seedDemo(clean, { users: USERS, now: () => NOW });

    const deps = build();
    const real = deps.ingredients.createPurchase.bind(deps.ingredients);
    let calls = 0;
    deps.ingredients.createPurchase = async (data) => {
      calls += 1;
      // Cae justo después de la primera compra de cada ingrediente de la tanda.
      if (calls === 4) throw new Error("fallo simulado");
      return real(data);
    };
    await expect(seedDemo(deps, { users: USERS, now: () => NOW })).rejects.toThrow(
      "fallo simulado",
    );
    expect(deps.ingredients.allPurchases().length).toBe(3);

    deps.ingredients.createPurchase = real;
    const resumed = await seedDemo(deps, { users: USERS, now: () => NOW });
    expect(resumed.purchases).toBe(clean.ingredients.allPurchases().length - 3);
    expect(deps.ingredients.allPurchases()).toHaveLength(clean.ingredients.allPurchases().length);
    expect(deps.ingredients.allMovements()).toHaveLength(deps.ingredients.allPurchases().length);
    await expectCoherentDemo(deps);
  });

  it("BR-12 si falla entre crear el plato y su receta, la segunda corrida le pone la receta", async () => {
    const deps = build();
    const real = deps.dishes.replaceRecipe.bind(deps.dishes);
    let calls = 0;
    deps.dishes.replaceRecipe = async (id, lines) => {
      calls += 1;
      if (calls === 2) throw new Error("fallo simulado");
      return real(id, lines);
    };
    await expect(seedDemo(deps, { users: USERS, now: () => NOW })).rejects.toThrow(
      "fallo simulado",
    );
    const broken = await deps.dishes.list({});
    expect(broken.filter((dish) => dish.recipe.length === 0)).toHaveLength(1);

    deps.dishes.replaceRecipe = real;
    const resumed = await seedDemo(deps, { users: USERS, now: () => NOW });
    expect(resumed.dishes).toBe(DEMO_DISHES.length - 1);
    expect((await deps.dishes.list({})).every((dish) => dish.recipe.length > 0)).toBe(true);
    await expectCoherentDemo(deps);
  });

  it("una corrida de otro día no agrega compras: se comparan por cantidad y precio, no por fecha", async () => {
    const deps = build();
    await seedDemo(deps, { users: USERS, now: () => NOW });
    const before = deps.ingredients.allPurchases().length;
    const later = new Date(NOW.getTime() + 5 * 86_400_000);
    const again = await seedDemo(deps, { users: USERS, now: () => later });
    expect(again.purchases).toBe(0);
    expect(deps.ingredients.allPurchases()).toHaveLength(before);
  });
});

describe("usuarios y arranque de la demo", () => {
  const base = {
    SEED_ADMIN_EMAIL: "admin@demo.local",
    SEED_ADMIN_PASSWORD: "AdminPropia-8472",
    SEED_INVENTARIO_PASSWORD: "InvPropia-8472",
    SEED_RRHH_EMAIL: "personal@demo.local",
    SEED_RRHH_PASSWORD: "RrhhPropia-8472",
  };

  it("BR-44 las contraseñas salen del entorno y las cortas se omiten con aviso", () => {
    const warnings: string[] = [];
    const users = demoUsersFromEnv(
      { ...base, SEED_INVENTARIO_PASSWORD: "corta" },
      { warn: (message) => warnings.push(message) },
    );
    expect(users.map((u) => u.role)).toEqual(["ADMIN", "RRHH"]);
    expect(warnings).toHaveLength(1);

    expect(demoUsersFromEnv(base).map((u) => `${u.role}:${u.email}`)).toEqual([
      "ADMIN:admin@demo.local",
      "INVENTARIO:inventario@demo.local",
      "RRHH:personal@demo.local",
    ]);
  });

  it("BR-44 sin contraseña en el entorno se genera una aleatoria y se marca como generada", () => {
    let n = 0;
    const users = demoUsersFromEnv(
      { SEED_ADMIN_EMAIL: "admin@demo.local" },
      { generate: () => `generada-${++n}-abcdef` },
    );
    expect(users).toHaveLength(3);
    expect(users.every((u) => u.generated === true)).toBe(true);
    expect(new Set(users.map((u) => u.password)).size).toBe(3);
    expect(generatePassword()).not.toBe(generatePassword());
    expect(generatePassword().length).toBeGreaterThanOrEqual(24);
  });

  it("BR-44 en producción una contraseña de ejemplo no se siembra y se avisa", () => {
    for (const password of EXAMPLE_SEED_PASSWORDS) {
      const warnings: string[] = [];
      const users = demoUsersFromEnv(
        {
          NODE_ENV: "production",
          SEED_ADMIN_EMAIL: "admin@demo.local",
          SEED_ADMIN_PASSWORD: password,
        },
        { warn: (message) => warnings.push(message), allRoles: false },
      );
      expect(users).toEqual([]);
      expect(warnings.join(" ")).toMatch(/contraseña de ejemplo/);
    }
    // Fuera de producción sí se acepta (desarrollo y pruebas).
    expect(
      demoUsersFromEnv(
        {
          NODE_ENV: "development",
          SEED_ADMIN_EMAIL: "a@demo.local",
          SEED_ADMIN_PASSWORD: "AdminDemo1234",
        },
        { allRoles: false },
      ),
    ).toHaveLength(1);
  });

  it("onUserCreated avisa solo de los usuarios nuevos", async () => {
    const deps = build();
    const created: string[] = [];
    const options = {
      users: USERS,
      now: () => NOW,
      onUserCreated: (u: { role: string }) => created.push(u.role),
    };
    await seedDemo(deps, options);
    await seedDemo(deps, options);
    expect(created).toEqual(["ADMIN", "INVENTARIO", "RRHH"]);
  });

  it("SEED_DEMO solo se activa con 'true'", () => {
    expect(isEnabled("true")).toBe(true);
    expect(isEnabled("TRUE")).toBe(true);
    expect(isEnabled("false")).toBe(false);
    expect(isEnabled("")).toBe(false);
    expect(isEnabled(undefined)).toBe(false);
  });

  it("sin correo de administrador el arranque no crea nada ni toca la base", async () => {
    const logs: string[] = [];
    await bootstrapDatabase(
      () => {
        throw new Error("no debe tocar la base de datos");
      },
      { SEED_ADMIN_EMAIL: "" },
      (message) => logs.push(message),
    );
    expect(logs.join(" ")).toMatch(/No se crea el administrador/);
  });
});
