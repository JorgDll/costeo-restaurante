import { describe, expect, it } from "vitest";
import { Decimal } from "../src/domain/costing/decimal";
import { seedDemo } from "../src/seed/demo";
import { DEMO_DISHES } from "../src/seed/demo-data";
import { DEMO_SALES_MENU, demoSalesDays, seedDemoSales } from "../src/seed/sales";
import {
  createMemoryDishRepository,
  createMemoryIngredientRepository,
  createMemoryInventoryRepository,
  createMemorySettingsRepository,
  createMemoryUserRepository,
} from "./helpers/memory";
import { createMemoryOrderRepository } from "./helpers/memory-orders";

/**
 * Ventas ficticias de la demo (BR-46) con repositorios en memoria: salen por los
 * mismos servicios que la API, así que el inventario y los valores congelados
 * quedan coherentes (BR-21, BR-35). La prueba contra PostgreSQL está en seed.db.test.ts.
 */

// Unas 600 órdenes por los servicios reales: con cobertura tarda más que los 5 s por defecto.
const SEED_TIMEOUT_MS = 60_000;

const NOW = new Date("2026-12-16T15:00:00.000Z");

const USERS = [
  { email: "admin@demo.local", password: "AdminDemo1234", fullName: "Admin", role: "ADMIN" },
] as const;

async function seeded() {
  const ingredients = createMemoryIngredientRepository();
  const dishes = createMemoryDishRepository(ingredients);
  const users = createMemoryUserRepository();
  const settings = createMemorySettingsRepository();
  await seedDemo(
    {
      users,
      ingredients,
      dishes,
      settings,
      payroll: {
        ensureEmployee: async () => ({ id: "e", created: false }),
        ensureWorkLog: async () => ({ created: false }),
        ensureFixedExpense: async () => ({ created: false }),
      },
    },
    { users: USERS, now: () => NOW },
  );
  const dishIds = new Map((await dishes.list({})).map((dish) => [dish.name, dish.id] as const));
  const orders = createMemoryOrderRepository(
    (id) => dishes.all().find((d) => d.id === id)?.name ?? id,
  );
  const admin = await users.findByEmail("admin@demo.local");
  const deps = {
    orders,
    dishes,
    ingredients,
    settings,
    inventory: createMemoryInventoryRepository(ingredients),
  };
  return { deps, dishIds, orders, ingredients, actorId: admin?.id ?? "" };
}

describe("semilla de ventas de la demo (memoria)", () => {
  it("BR-46 los días van del primero del mes anterior hasta ayer, en días de Panamá", () => {
    const days = demoSalesDays(NOW);
    expect(days[0]).toBe("2026-11-01");
    expect(days.at(-1)).toBe("2026-12-15");
    expect(days).toHaveLength(30 + 15);
    // En enero el mes anterior es diciembre del año anterior.
    expect(demoSalesDays(new Date("2027-01-03T15:00:00.000Z"))[0]).toBe("2026-12-01");
  });

  it("todos los platos del menú de ventas existen en la demo", () => {
    const names = new Set<string>(DEMO_DISHES.map((dish) => dish.name));
    for (const name of DEMO_SALES_MENU) expect(names.has(name)).toBe(true);
  });

  it(
    "siembra órdenes, facturas, anuladas y pérdidas coherentes con el inventario",
    async () => {
      const { deps, dishIds, orders, ingredients, actorId } = await seeded();
      const summary = await seedDemoSales(deps, dishIds, { actorId, now: () => NOW });

      expect(summary.orders).toBeGreaterThan(40);
      expect(summary.invoices).toBeGreaterThan(30);
      expect(summary.voided).toBeGreaterThan(0);
      expect(summary.lostLines).toBeGreaterThan(0);
      expect(summary.cancelledLines).toBeGreaterThan(0);
      expect(summary.openOrders).toBe(2);

      const invoices = orders.allInvoices();
      expect(invoices).toHaveLength(summary.invoices);
      expect(invoices.filter((invoice) => invoice.status === "ANULADA")).toHaveLength(
        summary.voided,
      );
      // Hay ventas en los dos meses (noviembre y diciembre).
      const months = new Set(invoices.map((invoice) => invoice.issuedAt.toISOString().slice(0, 7)));
      expect(months).toEqual(new Set(["2026-11", "2026-12"]));

      // BR-21: cada línea que pasó a cocina tiene su SALIDA_PREPARACION y el stock nunca queda negativo.
      const salidas = ingredients.allMovements().filter((m) => m.type === "SALIDA_PREPARACION");
      expect(salidas.length).toBeGreaterThan(0);
      const stock = new Map<string, Decimal>();
      for (const movement of ingredients.allMovements()) {
        stock.set(
          movement.ingredientId,
          (stock.get(movement.ingredientId) ?? new Decimal(0)).plus(movement.quantityBase),
        );
      }
      for (const total of stock.values()) expect(total.isNegative()).toBe(false);
      // BR-35: toda línea en cocina, facturada o perdida congeló precio y costo.
      for (const line of orders.allLines()) {
        if (line.status !== "TOMADA" && line.status !== "CANCELADA") {
          expect(line.unitPrice).not.toBeNull();
          expect(line.unitCost).not.toBeNull();
        }
      }
    },
    SEED_TIMEOUT_MS,
  );

  it(
    "BR-46 es determinista e idempotente: con órdenes existentes no agrega nada",
    async () => {
      const first = await seeded();
      await seedDemoSales(first.deps, first.dishIds, { actorId: first.actorId, now: () => NOW });
      const before = first.orders.allLines().length;
      const again = await seedDemoSales(first.deps, first.dishIds, {
        actorId: first.actorId,
        now: () => NOW,
      });
      expect(again).toEqual({
        orders: 0,
        invoices: 0,
        voided: 0,
        lostLines: 0,
        cancelledLines: 0,
        openOrders: 0,
      });
      expect(first.orders.allLines()).toHaveLength(before);

      // Otra base con los mismos datos recibe exactamente las mismas ventas.
      const second = await seeded();
      const twin = await seedDemoSales(second.deps, second.dishIds, {
        actorId: second.actorId,
        now: () => NOW,
      });
      expect(second.orders.allLines().map((line) => line.portions)).toEqual(
        first.orders.allLines().map((line) => line.portions),
      );
      expect(twin.orders).toBeGreaterThan(0);
    },
    SEED_TIMEOUT_MS,
  );

  it("sin platos del menú en la base no siembra nada", async () => {
    const { deps, actorId } = await seeded();
    const summary = await seedDemoSales(deps, new Map(), { actorId, now: () => NOW });
    expect(summary.orders).toBe(0);
  });
});
