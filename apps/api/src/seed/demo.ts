import { toDecimal } from "../domain/costing";
import type { DishRepository } from "../modules/dishes/repository";
import type { IngredientRepository } from "../modules/ingredients/repository";
import { createIngredient, registerPurchase } from "../modules/ingredients/service";
import type { SettingsRepository } from "../modules/settings/repository";
import type { UserRepository } from "../modules/users/repository";
import { ensureUser } from "../modules/users/service";
import { DEMO_DISHES, DEMO_EMPLOYEES, DEMO_FIXED_EXPENSES, DEMO_INGREDIENTS } from "./demo-data";
import type { DemoPayrollRepository } from "./payroll";

/**
 * Semilla de la demo "Taberna El Olivar Demo" (docs/DATABASE.md §7, BR-46).
 *
 * Trabaja sobre los repositorios y servicios de la API, no sobre Prisma: las
 * compras pasan por `registerPurchase`, así el costo por unidad base (BR-05) y
 * el movimiento ENTRADA (BR-20) salen del mismo código que usa el endpoint.
 * Es idempotente: lo que ya existe (por nombre o correo) no se toca ni se
 * duplica, y un ingrediente con compras no recibe otras.
 */

export interface DemoUserInput {
  email: string;
  password: string;
  fullName: string;
  role: "ADMIN" | "INVENTARIO" | "RRHH";
  /** La contraseña la generó el bootstrap (no venía del entorno). */
  generated?: boolean;
}

export interface DemoSeedDeps {
  users: UserRepository;
  ingredients: IngredientRepository;
  dishes: DishRepository;
  settings: SettingsRepository;
  payroll: DemoPayrollRepository;
}

export interface DemoSeedOptions {
  /** Usuarios de la demo; el ADMIN es el que firma las compras. */
  users: readonly DemoUserInput[];
  /** Reloj inyectable para las pruebas. */
  now?: () => Date;
  /** Se llama por cada usuario creado en esta corrida (no por los que ya existían). */
  onUserCreated?: (user: DemoUserInput) => void;
}

export interface DemoSeedSummary {
  users: number;
  ingredients: number;
  purchases: number;
  dishes: number;
  employees: number;
  workLogs: number;
  fixedExpenses: number;
}

const MS_PER_DAY = 86_400_000;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(now: Date, days: number): string {
  return isoDay(new Date(now.getTime() - days * MS_PER_DAY));
}

/**
 * Jornadas del mes anterior completo y del mes en curso (BR-27): solo hasta ayer,
 * nunca en el futuro, con los lunes libres y 6 u 8 horas según el día. Determinista.
 */
function monthlyWorkDays(now: Date): { day: string; hours: string }[] {
  const days: { day: string; hours: string }[] = [];
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const yesterday = Math.floor(now.getTime() / MS_PER_DAY) * MS_PER_DAY - MS_PER_DAY;
  for (let t = monthStart; t <= yesterday; t += MS_PER_DAY) {
    const date = new Date(t);
    if (date.getUTCDay() === 1) continue;
    days.push({ day: isoDay(date), hours: date.getUTCDate() % 2 === 0 ? "8" : "6" });
  }
  return days;
}

export async function seedDemo(
  deps: DemoSeedDeps,
  options: DemoSeedOptions,
): Promise<DemoSeedSummary> {
  const now = (options.now ?? (() => new Date()))();
  const summary: DemoSeedSummary = {
    users: 0,
    ingredients: 0,
    purchases: 0,
    dishes: 0,
    employees: 0,
    workLogs: 0,
    fixedExpenses: 0,
  };

  // Usuarios: uno por rol (BR-43). Las contraseñas vienen del entorno.
  for (const user of options.users) {
    const { created } = await ensureUser(deps.users, user);
    if (created) {
      summary.users += 1;
      options.onUserCreated?.(user);
    }
  }
  const admin = await deps.users.findByEmail(
    (options.users.find((user) => user.role === "ADMIN")?.email ?? "").trim().toLowerCase(),
  );
  if (!admin)
    throw new Error("La semilla de la demo necesita un usuario ADMIN que firme las compras.");

  // Configuración por defecto: margen mínimo 30 %, cargas BR-29, impuesto BR-34.
  // `get()` crea la fila con los valores por defecto del esquema si falta y no
  // pisa lo que el administrador haya cambiado.
  await deps.settings.get();

  // Ingredientes y compras.
  const existing = new Map<string, string>();
  const { items } = await deps.ingredients.list({ skip: 0, take: 10_000 });
  for (const item of items) existing.set(item.name, item.id);

  for (const spec of DEMO_INGREDIENTS) {
    let id = existing.get(spec.name);
    if (id === undefined) {
      const created = await createIngredient(deps.ingredients, {
        name: spec.name,
        category: spec.category,
        baseUnit: spec.baseUnit,
        defaultPurchaseUnit: spec.defaultPurchaseUnit,
        minStock: spec.minStock ?? "0",
        ...(spec.wasteReferenceKey === undefined
          ? {}
          : { wasteReferenceKey: spec.wasteReferenceKey }),
        ...(spec.wastePct === undefined ? {} : { wastePct: spec.wastePct }),
      });
      id = created.id;
      existing.set(spec.name, id);
      summary.ingredients += 1;
    }
    // Reanudable: solo se registran las compras que faltan (se comparan por
    // cantidad, unidad y precio, no por fecha, que cambia con el día de la
    // corrida). Así una corrida interrumpida entre dos compras se completa.
    const history = await deps.ingredients.purchasesOf([id]);
    const pending = [...history];
    for (const purchase of spec.purchases) {
      const index = pending.findIndex(
        (done) =>
          done.unit === purchase.unit &&
          toDecimal(done.quantity).equals(toDecimal(purchase.quantity)) &&
          toDecimal(done.totalPrice).equals(toDecimal(purchase.totalPrice)),
      );
      if (index >= 0) {
        pending.splice(index, 1);
        continue;
      }
      await registerPurchase(deps.ingredients, undefined, id, admin.id, {
        purchasedAt: daysAgo(now, purchase.daysAgo),
        quantity: purchase.quantity,
        unit: purchase.unit,
        totalPrice: purchase.totalPrice,
        ...(spec.supplier === undefined ? {} : { supplier: spec.supplier }),
      });
      summary.purchases += 1;
    }
  }

  // Platos con receta. Uno ya existente se respeta tal cual.
  const dishes = await deps.dishes.list({});
  const dishesByName = new Map(dishes.map((dish) => [dish.name, dish]));
  for (const spec of DEMO_DISHES) {
    const found = dishesByName.get(spec.name);
    // Un plato con receta se respeta tal cual; uno sin líneas (corrida
    // interrumpida entre crear y reemplazar la receta) se completa.
    if (found !== undefined && found.recipe.length > 0) continue;
    const lines = spec.recipe.map((line) => {
      const ingredientId = existing.get(line.ingredient);
      if (ingredientId === undefined) {
        throw new Error(`La receta de ${spec.name} usa un ingrediente desconocido.`);
      }
      return { ingredientId, netQuantityBase: line.netQuantityBase };
    });
    const dish =
      found ??
      (await deps.dishes.create({
        name: spec.name,
        category: spec.category,
        salePrice: spec.salePrice,
        active: true,
      }));
    await deps.dishes.replaceRecipe(dish.id, lines);
    summary.dishes += 1;
  }

  // Personal, horas del mes y gastos fijos.
  const workDays = monthlyWorkDays(now);
  for (const spec of DEMO_EMPLOYEES) {
    const { id, created } = await deps.payroll.ensureEmployee(spec);
    if (created) summary.employees += 1;
    if (spec.payType !== "POR_HORA") continue;
    for (const { day, hours } of workDays) {
      const log = await deps.payroll.ensureWorkLog(id, day, hours);
      if (log.created) summary.workLogs += 1;
    }
  }
  for (const spec of DEMO_FIXED_EXPENSES) {
    const { created } = await deps.payroll.ensureFixedExpense(spec);
    if (created) summary.fixedExpenses += 1;
  }

  return summary;
}
