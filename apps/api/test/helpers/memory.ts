import { randomUUID } from "node:crypto";
import type { Role, SettingsDto } from "@costeo/shared";
import { type AppOptions, createApp } from "../../src/app";
import { parseEnv } from "../../src/config/env";
import type { AppDeps } from "../../src/deps";
import { findCurrentPurchase } from "../../src/domain/costing/current-price";
import { Decimal } from "../../src/domain/costing/decimal";
import { type Clock, systemClock } from "../../src/lib/clock";
import type { AlertNotifier } from "../../src/modules/alerts/notifier";
import { hashPassword } from "../../src/modules/auth/password";
import { signToken } from "../../src/modules/auth/token";
import {
  type DishCreateData,
  type DishListFilter,
  DishNameTakenError,
  DishNotFoundError,
  type DishRecord,
  type DishRepository,
  type DishUpdateData,
  RecipeInactiveIngredientsError,
  type RecipeLineData,
  type RecipeLineRecord,
} from "../../src/modules/dishes/repository";
import {
  type CreatePurchaseData,
  type IngredientCreateData,
  IngredientNameTakenError,
  type IngredientRecord,
  type IngredientRepository,
  type IngredientUpdateData,
  type IngredientUsage,
  type PurchaseRecord,
} from "../../src/modules/ingredients/repository";
import {
  InsufficientStockError,
  InventoryIngredientInactiveError,
  InventoryIngredientNotFoundError,
  type InventoryRepository,
  type KardexRecord,
  type MovementRecord,
  type StockChange,
  type StockShortage,
} from "../../src/modules/inventory/repository";
import type { SettingsRepository } from "../../src/modules/settings/repository";
import {
  EmailTakenError,
  type UserRecord,
  type UserRepository,
} from "../../src/modules/users/repository";
import { fakeEnv } from "./fakeEnv";
import { createMemoryAlertRepository, createRecordingNotifier } from "./memory-alerts";
import { createMemoryEmployeeRepository, createMemoryFixedExpenseRepository } from "./memory-opex";
import { createMemoryOrderRepository } from "./memory-orders";
import { createMemoryReportRepository } from "./memory-reports";

/**
 * Repositorios en memoria: las pruebas de integración de la API corren sin
 * PostgreSQL inyectándolos en `createApp` (docs/TESTS.md, "Sin base de datos").
 */
export function createMemoryUserRepository(initial: UserRecord[] = []): UserRepository & {
  all(): UserRecord[];
} {
  const rows = new Map<string, UserRecord>(initial.map((user) => [user.id, user]));
  const emailTaken = (email: string, exceptId?: string) =>
    [...rows.values()].some((user) => user.email === email && user.id !== exceptId);
  return {
    all: () => [...rows.values()],
    async findByEmail(email) {
      return [...rows.values()].find((user) => user.email === email) ?? null;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async list({ skip, take }) {
      const items = [...rows.values()].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );
      return { items: items.slice(skip, skip + take), total: items.length };
    },
    async create(data) {
      if (emailTaken(data.email)) throw new EmailTakenError();
      const now = new Date();
      const user: UserRecord = {
        id: randomUUID(),
        active: true,
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      rows.set(user.id, user);
      return user;
    },
    async update(id, data) {
      const current = rows.get(id);
      if (!current) return null;
      if (data.email !== undefined && emailTaken(data.email, id)) throw new EmailTakenError();
      const updated = { ...current, ...data, updatedAt: new Date() };
      rows.set(id, updated);
      return updated;
    },
  };
}

export const DEFAULT_SETTINGS: SettingsDto = {
  minMarginPct: "30.00",
  sellsAlcohol: false,
  taxRatePct: "7.00",
  cssPct: "13.25",
  eduInsurancePct: "1.50",
  occupationalRiskPct: "2.10",
  alertEmailTo: "admin@demo.local",
};

export function createMemorySettingsRepository(): SettingsRepository {
  let current: SettingsDto = { ...DEFAULT_SETTINGS };
  return {
    async get() {
      return { ...current };
    },
    async update(data) {
      current = { ...current, ...data };
      return { ...current };
    },
  };
}

/** Movimiento de inventario en memoria, para inspeccionar las ENTRADA (BR-20). */
export interface MemoryMovement {
  id: string;
  ingredientId: string;
  type: "ENTRADA" | "SALIDA_PREPARACION" | "SALIDA_MERMA" | "AJUSTE";
  quantityBase: string;
  reason: string;
  purchaseId: string | null;
  orderLineId?: string | null;
  createdById: string;
  occurredAt: Date;
}

/**
 * Repositorio en memoria de ingredientes y compras. `now` permite fijar el
 * reloj y probar el desempate de BR-06 por fecha de registro de la compra.
 */
export function createMemoryIngredientRepository(
  options: { now?: () => Date } = {},
): IngredientRepository & {
  all(): IngredientRecord[];
  allPurchases(): PurchaseRecord[];
  allMovements(): MemoryMovement[];
  /** Simula que una receta usa el ingrediente, para el 409 del borrado (BR-45). */
  useInRecipe(ingredientId: string): void;
} {
  const rows = new Map<string, IngredientRecord>();
  const purchases = new Map<string, PurchaseRecord>();
  const movements: MemoryMovement[] = [];
  const recipeUse = new Map<string, number>();
  const now = options.now ?? (() => new Date());
  const nameTaken = (name: string, exceptId?: string) =>
    [...rows.values()].some((row) => row.name === name && row.id !== exceptId);

  return {
    all: () => [...rows.values()],
    allPurchases: () => [...purchases.values()],
    allMovements: () => movements,
    useInRecipe: (ingredientId) =>
      recipeUse.set(ingredientId, (recipeUse.get(ingredientId) ?? 0) + 1),

    async list({ skip, take }) {
      const items = [...rows.values()].sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
      );
      return { items: items.slice(skip, skip + take), total: items.length };
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async findByIds(ids) {
      return ids.flatMap((id) => {
        const row = rows.get(id);
        return row === undefined ? [] : [row];
      });
    },
    async currentUnitCosts(ingredientIds) {
      const costs = new Map<string, string>();
      for (const id of new Set(ingredientIds)) {
        // BR-06: la compra más reciente por fecha y, a igual fecha, la última registrada.
        const current = findCurrentPurchase(
          [...purchases.values()].filter((purchase) => purchase.ingredientId === id),
        );
        if (current !== null) costs.set(id, current.unitCostBase);
      }
      return costs;
    },
    async create(data: IngredientCreateData) {
      if (nameTaken(data.name)) throw new IngredientNameTakenError();
      const timestamp = now();
      const record: IngredientRecord = {
        id: randomUUID(),
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...data,
      };
      rows.set(record.id, record);
      return record;
    },
    async update(id, data: IngredientUpdateData) {
      const current = rows.get(id);
      if (!current) return null;
      if (data.name !== undefined && nameTaken(data.name, id)) throw new IngredientNameTakenError();
      const defined = Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined),
      );
      const updated = { ...current, ...defined, updatedAt: now() } as IngredientRecord;
      rows.set(id, updated);
      return updated;
    },
    async usage(id): Promise<IngredientUsage> {
      return {
        recipeItems: recipeUse.get(id) ?? 0,
        purchases: [...purchases.values()].filter((p) => p.ingredientId === id).length,
        movements: movements.filter((m) => m.ingredientId === id).length,
        alerts: 0,
      };
    },
    async remove(id) {
      return rows.delete(id);
    },
    async listPurchases(ingredientId, { skip, take }) {
      const items = [...purchases.values()]
        .filter((p) => p.ingredientId === ingredientId)
        .sort(
          (a, b) =>
            b.purchasedAt.getTime() - a.purchasedAt.getTime() ||
            b.createdAt.getTime() - a.createdAt.getTime(),
        );
      return { items: items.slice(skip, skip + take), total: items.length };
    },
    async purchasesOf(ingredientIds) {
      const ids = new Set(ingredientIds);
      return [...purchases.values()].filter((p) => ids.has(p.ingredientId));
    },
    async movementSums(ingredientIds) {
      const sums = new Map<string, string>();
      for (const id of ingredientIds) {
        const own = movements.filter((m) => m.ingredientId === id);
        if (own.length === 0) continue;
        // BR-20: stock = Σ movimientos, con decimal exacto (BR-02).
        const total = own.reduce((acc, m) => acc.plus(m.quantityBase), new Decimal("0"));
        sums.set(id, total.toString());
      }
      return sums;
    },
    async createPurchase(data: CreatePurchaseData) {
      const { quantityBase, ...purchase } = data;
      const timestamp = now();
      const record: PurchaseRecord = {
        id: randomUUID(),
        createdAt: timestamp,
        ...purchase,
      };
      purchases.set(record.id, record);
      // BR-20: la ENTRADA acompaña a la compra en el mismo registro.
      movements.push({
        id: randomUUID(),
        ingredientId: data.ingredientId,
        type: "ENTRADA",
        quantityBase,
        reason: data.supplier === null ? "Compra" : `Compra a ${data.supplier}`,
        purchaseId: record.id,
        createdById: data.createdById,
        occurredAt: timestamp,
      });
      return record;
    },
  };
}

/**
 * Repositorio en memoria del inventario: comparte filas y movimientos con el
 * repositorio de ingredientes, como en la BD. Cada operación es síncrona por
 * dentro (sin `await` entre leer y escribir), así que equivale a la
 * transacción con bloqueo de la implementación Prisma.
 */
export function createMemoryInventoryRepository(
  ingredients: ReturnType<typeof createMemoryIngredientRepository>,
  options: { now?: () => Date } = {},
): InventoryRepository {
  const now = options.now ?? (() => new Date());
  const stockOf = (ingredientId: string): Decimal =>
    ingredients
      .allMovements()
      .filter((m) => m.ingredientId === ingredientId)
      .reduce((acc, m) => acc.plus(m.quantityBase), new Decimal("0"));
  const toRecord = (m: MemoryMovement): MovementRecord => ({
    id: m.id,
    ingredientId: m.ingredientId,
    type: m.type,
    quantityBase: m.quantityBase,
    reason: m.reason,
    purchaseId: m.purchaseId,
    orderLineId: m.orderLineId ?? null,
    createdById: m.createdById,
    occurredAt: m.occurredAt,
  });

  return {
    async listStock() {
      return [...ingredients.all()]
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .map((ingredient) => ({ ingredient, stock: stockOf(ingredient.id).toString() }));
    },
    async findStock(ingredientId) {
      const ingredient = ingredients.all().find((row) => row.id === ingredientId);
      return ingredient === undefined
        ? null
        : { ingredient, stock: stockOf(ingredientId).toString() };
    },
    async listKardex(ingredientId, { skip, take }) {
      // Orden cronológico (los empates conservan el orden de inserción) y saldo acumulado.
      const own = ingredients
        .allMovements()
        .filter((m) => m.ingredientId === ingredientId)
        .map((m, index) => ({ m, index }))
        .sort((a, b) => a.m.occurredAt.getTime() - b.m.occurredAt.getTime() || a.index - b.index);
      let balance = new Decimal("0");
      const ledger: KardexRecord[] = own.map(({ m }) => {
        balance = balance.plus(m.quantityBase);
        return { ...toRecord(m), balanceAfter: balance.toString() };
      });
      ledger.reverse();
      return { items: ledger.slice(skip, skip + take), total: ledger.length };
    },
    async recordMovements(entries, { requireActive, withinTransaction }) {
      const ids = [...new Set(entries.map((entry) => entry.ingredientId))].sort();
      for (const id of ids) {
        const ingredient = ingredients.all().find((row) => row.id === id);
        if (ingredient === undefined) throw new InventoryIngredientNotFoundError(id);
        if (requireActive && !ingredient.active) throw new InventoryIngredientInactiveError(id);
      }
      const changes: StockChange[] = [];
      const shortages: StockShortage[] = [];
      for (const id of ids) {
        const before = stockOf(id);
        const change = entries
          .filter((entry) => entry.ingredientId === id)
          .reduce((acc, entry) => acc.plus(entry.quantityBase), new Decimal("0"));
        const after = before.plus(change);
        changes.push({ ingredientId: id, before: before.toString(), after: after.toString() });
        if (after.isNegative()) {
          const ingredient = ingredients.all().find((row) => row.id === id);
          shortages.push({
            ingredientId: id,
            name: ingredient?.name ?? id,
            baseUnit: ingredient?.baseUnit ?? "U",
            required: change.negated().toString(),
            available: before.toString(),
          });
        }
      }
      // Todo o nada: si algo no alcanza no se escribe ningún movimiento.
      if (shortages.length > 0) throw new InsufficientStockError(shortages);
      const startedAt = now().getTime();
      const created = entries.map((entry, index): MemoryMovement => {
        const occurredAt = new Date(startedAt + index);
        const movement: MemoryMovement = {
          id: randomUUID(),
          ingredientId: entry.ingredientId,
          type: entry.type,
          quantityBase: entry.quantityBase,
          reason: entry.reason,
          purchaseId: null,
          orderLineId: entry.orderLineId ?? null,
          createdById: entry.createdById,
          occurredAt,
        };
        ingredients.allMovements().push(movement);
        return movement;
      });
      // Misma semántica que la transacción de Prisma: si la escritura extra
      // falla, los movimientos recién agregados se retiran (todo o nada).
      if (withinTransaction !== undefined) {
        try {
          await withinTransaction({});
        } catch (error) {
          const all = ingredients.allMovements();
          for (const movement of created) all.splice(all.indexOf(movement), 1);
          throw error;
        }
      }
      return { movements: created.map(toRecord), changes };
    },
  };
}

interface MemoryDish {
  id: string;
  name: string;
  category: string;
  salePrice: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  lines: { id: string; ingredientId: string; netQuantityBase: string }[];
}

/**
 * Repositorio en memoria de platos y recetas. Lee los ingredientes del
 * repositorio de ingredientes (la misma fuente que el servicio), igual que
 * PostgreSQL los une por la FK de `recipe_items`.
 */
export function createMemoryDishRepository(
  ingredients: IngredientRepository,
  options: { now?: () => Date } = {},
): DishRepository & {
  all(): DishRecord[];
  /** Cuántas veces se reemplazó una receta con éxito (para probar la atomicidad). */
  recipeWrites(): number;
} {
  const rows = new Map<string, MemoryDish>();
  const now = options.now ?? (() => new Date());
  let recipeWriteCount = 0;
  const nameTaken = (name: string, exceptId?: string) =>
    [...rows.values()].some((row) => row.name === name && row.id !== exceptId);

  async function toRecord(row: MemoryDish): Promise<DishRecord> {
    const found = await ingredients.findByIds(row.lines.map((line) => line.ingredientId));
    const byId = new Map(found.map((ingredient) => [ingredient.id, ingredient]));
    const recipe = row.lines.flatMap((line): RecipeLineRecord[] => {
      const ingredient = byId.get(line.ingredientId);
      if (ingredient === undefined) return [];
      return [
        {
          id: line.id,
          ingredientId: line.ingredientId,
          netQuantityBase: line.netQuantityBase,
          ingredient: {
            id: ingredient.id,
            name: ingredient.name,
            baseUnit: ingredient.baseUnit,
            wastePct: ingredient.wastePct,
            wasteOrigin: ingredient.wasteOrigin,
            active: ingredient.active,
          },
        },
      ];
    });
    recipe.sort((a, b) => (a.ingredient.name < b.ingredient.name ? -1 : 1));
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      salePrice: row.salePrice,
      active: row.active,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      recipe,
    };
  }

  return {
    all: () => [...rows.values()].map((row) => ({ ...row, recipe: [] })),
    recipeWrites: () => recipeWriteCount,
    async list(filter: DishListFilter) {
      const matching = [...rows.values()]
        .filter(
          (row) =>
            filter.q === undefined || row.name.toLowerCase().includes(filter.q.toLowerCase()),
        )
        .filter((row) => filter.active === undefined || row.active === filter.active)
        .filter(
          (row) =>
            filter.usesIngredientId === undefined ||
            row.lines.some((line) => line.ingredientId === filter.usesIngredientId),
        )
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      return Promise.all(matching.map(toRecord));
    },
    async findById(id) {
      const row = rows.get(id);
      return row === undefined ? null : toRecord(row);
    },
    async create(data: DishCreateData) {
      if (nameTaken(data.name)) throw new DishNameTakenError();
      const timestamp = now();
      const row: MemoryDish = {
        id: randomUUID(),
        ...data,
        createdAt: timestamp,
        updatedAt: timestamp,
        lines: [],
      };
      rows.set(row.id, row);
      return toRecord(row);
    },
    async update(id, data: DishUpdateData) {
      const current = rows.get(id);
      if (current === undefined) return null;
      if (data.name !== undefined && nameTaken(data.name, id)) throw new DishNameTakenError();
      const defined = Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined),
      );
      const updated = { ...current, ...defined, updatedAt: now() } as MemoryDish;
      rows.set(id, updated);
      return toRecord(updated);
    },
    async replaceRecipe(dishId, lines: readonly RecipeLineData[]) {
      const current = rows.get(dishId);
      if (current === undefined) throw new DishNotFoundError();
      // Igual que la transacción de PostgreSQL: revalida los ingredientes al escribir (BR-45).
      const found = await ingredients.findByIds(lines.map((line) => line.ingredientId));
      const inactive = found.filter((ingredient) => !ingredient.active).map((i) => i.id);
      if (inactive.length > 0) throw new RecipeInactiveIngredientsError(inactive);
      const updated: MemoryDish = {
        ...current,
        updatedAt: now(),
        lines: lines.map((line) => ({ id: randomUUID(), ...line })),
      };
      rows.set(dishId, updated);
      recipeWriteCount += 1;
      return toRecord(updated);
    },
  };
}

/** Contraseña ficticia de las pruebas (BR-46). */
export const TEST_PASSWORD = "ClaveDemo12345";

export interface TestUsers {
  admin: UserRecord;
  inventario: UserRecord;
  rrhh: UserRecord;
  inactivo: UserRecord;
}

export async function buildTestApp(
  options: AppOptions = {},
  deps: Omit<
    Partial<AppDeps>,
    | "users"
    | "ingredients"
    | "dishes"
    | "inventory"
    | "employees"
    | "fixedExpenses"
    | "alerts"
    | "alertNotifier"
  > & {
    /** Repositorio en memoria de usuarios: conserva el helper `all()` de las pruebas. */
    users?: ReturnType<typeof createMemoryUserRepository>;
    /** Repositorio en memoria de ingredientes: conserva `allMovements()` y `useInRecipe()`. */
    ingredients?: ReturnType<typeof createMemoryIngredientRepository>;
    /** Repositorio en memoria de platos: conserva `recipeWrites()`. */
    dishes?: ReturnType<typeof createMemoryDishRepository>;
    /** Repositorio de inventario (por defecto, en memoria y compartido con `ingredients`). */
    inventory?: InventoryRepository;
    /** Repositorio en memoria de empleados y jornadas (S3). */
    employees?: ReturnType<typeof createMemoryEmployeeRepository>;
    /** Repositorio en memoria de gastos fijos (S3). */
    fixedExpenses?: ReturnType<typeof createMemoryFixedExpenseRepository>;
    /** Repositorio en memoria de alertas (S2); imita el índice único parcial (BR-24). */
    alerts?: ReturnType<typeof createMemoryAlertRepository>;
    /** Notificador de correo; por defecto uno que registra los envíos sin salir a la red (BR-25). */
    alertNotifier?: AlertNotifier;
    /** Reloj fijo para probar "hoy" y "el futuro" (BR-27). */
    clock?: Clock;
  } = {},
) {
  const env = parseEnv(fakeEnv());
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const mk = (email: string, role: Role, active = true): UserRecord => ({
    id: randomUUID(),
    email,
    passwordHash,
    fullName: `Usuario ${role}`,
    role,
    active,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const seeded: TestUsers = {
    admin: mk("admin@demo.local", "ADMIN"),
    inventario: mk("cocina@demo.local", "INVENTARIO"),
    rrhh: mk("rrhh@demo.local", "RRHH"),
    inactivo: mk("baja@demo.local", "RRHH", false),
  };
  const users = deps.users ?? createMemoryUserRepository(Object.values(seeded));
  const settings = deps.settings ?? createMemorySettingsRepository();
  const ingredients = deps.ingredients ?? createMemoryIngredientRepository();
  const dishes = deps.dishes ?? createMemoryDishRepository(ingredients);
  const inventory = deps.inventory ?? createMemoryInventoryRepository(ingredients);
  const employees = deps.employees ?? createMemoryEmployeeRepository();
  const fixedExpenses = deps.fixedExpenses ?? createMemoryFixedExpenseRepository();
  const alerts =
    deps.alerts ??
    createMemoryAlertRepository(async (type, id) =>
      type === "MARGEN_BAJO"
        ? ((await dishes.findById(id))?.name ?? id)
        : (ingredients.all().find((row) => row.id === id)?.name ?? id),
    );
  const alertNotifier = deps.alertNotifier ?? createRecordingNotifier();
  const orders = createMemoryOrderRepository(
    (dishId) => dishes.all().find((dish) => dish.id === dishId)?.name ?? dishId,
  );
  const reports =
    deps.reports ?? createMemoryReportRepository(orders, () => ingredients.allPurchases());
  const resolved: AppDeps = {
    users,
    settings,
    ingredients,
    dishes,
    inventory,
    employees,
    fixedExpenses,
    clock: deps.clock ?? systemClock,
    alerts,
    alertNotifier,
    orders,
    reports,
    ...(deps.ingredientEvents === undefined ? {} : { ingredientEvents: deps.ingredientEvents }),
    ...(deps.inventoryEvents === undefined ? {} : { inventoryEvents: deps.inventoryEvents }),
  };
  const app = createApp(env, resolved, { loginRateLimit: false, ...options });

  /** Token válido firmado como lo hace el login (sin pasar por argon2 en cada prueba). */
  const tokenFor = (user: UserRecord) =>
    signToken({ userId: user.id, role: user.role }, env.jwtSecret, "1h");
  return {
    app,
    env,
    users,
    settings,
    ingredients,
    dishes,
    inventory,
    employees,
    fixedExpenses,
    alerts,
    alertNotifier,
    orders,
    seeded,
    tokenFor,
  };
}
