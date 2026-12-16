import { randomBytes } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client";
import { EXAMPLE_SEED_PASSWORDS } from "../config/env";
import { createPrismaAlertRepository } from "../modules/alerts/repository";
import { createAlertEvaluator } from "../modules/alerts/service";
import { createPrismaDishRepository } from "../modules/dishes/repository";
import { createPrismaIngredientRepository } from "../modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../modules/inventory/repository";
import { createPrismaOrderRepository } from "../modules/orders/repository";
import { createPrismaSettingsRepository } from "../modules/settings/repository";
import { createPrismaUserRepository } from "../modules/users/repository";
import { ensureAdmin } from "../modules/users/service";
import { type DemoSeedSummary, type DemoUserInput, seedDemo } from "./demo";
import { DEMO_DISHES, DEMO_INGREDIENTS } from "./demo-data";
import { createPrismaDemoPayrollRepository } from "./payroll";
import { type DemoSalesSummary, seedDemoSales } from "./sales";

/**
 * Arranque de datos de la demo. Lo usan `prisma/seed.ts` (desarrollo),
 * `scripts/create-admin.ts` y `scripts/bootstrap.ts`, que es el que corre el
 * contenedor al arrancar (docker/entrypoint.sh). Ninguna contraseña vive en el
 * repo (BR-44, BR-46): todas vienen de variables de entorno.
 */

const MIN_PASSWORD_LENGTH = 8;

type Environment = Readonly<Record<string, string | undefined>>;

/** Interpreta "true" (sin distinguir mayúsculas) como verdadero; lo demás es falso. */
export function isEnabled(value: string | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "true";
}

/** Contraseña aleatoria de un solo uso (el log del primer arranque la muestra una vez). */
export function generatePassword(): string {
  return randomBytes(18).toString("base64url");
}

export interface DemoUsersOptions {
  warn?: (message: string) => void;
  /** Genera la contraseña aleatoria; inyectable para las pruebas. */
  generate?: () => string;
  /** Si es false, solo se devuelve el ADMIN (arranque sin demo). */
  allRoles?: boolean;
}

/**
 * Usuarios de la demo a partir del entorno: el ADMIN de `SEED_ADMIN_*`, un
 * INVENTARIO (`SEED_INVENTARIO_*`) y un RRHH (`SEED_RRHH_*`). Sin contraseña
 * en el entorno se genera una aleatoria (`generated`), así un `.env` recién
 * copiado levanta una demo usable sin contraseñas públicas. En producción una
 * contraseña de ejemplo (`EXAMPLE_SEED_PASSWORDS`) o demasiado corta no se
 * usa y el usuario se omite con un aviso (BR-44, BR-46).
 */
export function demoUsersFromEnv(
  env: Environment,
  options: DemoUsersOptions = {},
): DemoUserInput[] {
  const warn = options.warn ?? (() => undefined);
  const generate = options.generate ?? generatePassword;
  const production = env.NODE_ENV === "production";
  const users: DemoUserInput[] = [];
  const add = (
    role: DemoUserInput["role"],
    fullName: string,
    email: string | undefined,
    password: string | undefined,
    variable: string,
  ) => {
    const cleanEmail = (email ?? "").trim();
    if (cleanEmail === "") {
      warn(`Sin usuario ${role} en la demo: define ${variable}_EMAIL.`);
      return;
    }
    const given = password ?? "";
    if (given === "") {
      users.push({ role, fullName, email: cleanEmail, password: generate(), generated: true });
      return;
    }
    if (given.length < MIN_PASSWORD_LENGTH) {
      warn(
        `Sin usuario ${role} en la demo: ${variable}_PASSWORD necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      );
      return;
    }
    if (production && EXAMPLE_SEED_PASSWORDS.includes(given)) {
      warn(
        `Sin usuario ${role} en la demo: ${variable}_PASSWORD es una contraseña de ejemplo y no se acepta en producción.`,
      );
      return;
    }
    users.push({ role, fullName, email: cleanEmail, password: given });
  };
  add("ADMIN", "Administrador Demo", env.SEED_ADMIN_EMAIL, env.SEED_ADMIN_PASSWORD, "SEED_ADMIN");
  if (options.allRoles === false) return users;
  add(
    "INVENTARIO",
    "Inventario Demo",
    env.SEED_INVENTARIO_EMAIL ?? "inventario@demo.local",
    env.SEED_INVENTARIO_PASSWORD,
    "SEED_INVENTARIO",
  );
  add(
    "RRHH",
    "Recursos Humanos Demo",
    env.SEED_RRHH_EMAIL ?? "rrhh@demo.local",
    env.SEED_RRHH_PASSWORD,
    "SEED_RRHH",
  );
  return users;
}

/** Muestra una sola vez la contraseña generada de un usuario recién creado. */
function logGenerated(log: (message: string) => void) {
  return (user: DemoUserInput) => {
    if (user.generated) {
      log(
        `Usuario ${user.role} creado: ${user.email} · contraseña generada (solo se muestra ahora): ${user.password}`,
      );
    }
  };
}

/** Siembra la demo completa sobre PostgreSQL. */
export async function seedDemoOnDatabase(
  getClient: () => PrismaClient,
  env: Environment,
  log: (message: string) => void = console.log,
): Promise<DemoSeedSummary> {
  const users = demoUsersFromEnv(env, { warn: log });
  const alertEmail = env.ALERT_EMAIL_TO ?? "admin@demo.local";
  const repositories = {
    users: createPrismaUserRepository(getClient),
    ingredients: createPrismaIngredientRepository(getClient),
    dishes: createPrismaDishRepository(getClient),
    settings: createPrismaSettingsRepository(getClient, alertEmail),
  };
  const summary = await seedDemo(
    { ...repositories, payroll: createPrismaDemoPayrollRepository(getClient) },
    { users, onUserCreated: logGenerated(log) },
  );
  // Ventas ficticias del mes anterior y del mes en curso (solo en una base sin órdenes).
  const admin = await repositories.users.findByEmail(
    (users.find((user) => user.role === "ADMIN")?.email ?? "").trim().toLowerCase(),
  );
  const dishIds = new Map(
    (await repositories.dishes.list({})).map((dish) => [dish.name, dish.id] as const),
  );
  // Las ventas son un adorno de la demo: si algo falla (p. ej. stock insuficiente en una base
  // con datos propios) se avisa y el arranque sigue; nunca debe impedir que el contenedor suba.
  let sales: DemoSalesSummary | null = null;
  if (admin !== null) {
    try {
      sales = await seedDemoSales(
        {
          orders: createPrismaOrderRepository(getClient),
          dishes: repositories.dishes,
          ingredients: repositories.ingredients,
          settings: repositories.settings,
          inventory: createPrismaInventoryRepository(getClient),
        },
        dishIds,
        { actorId: admin.id },
      );
    } catch (error) {
      log(
        `No se pudieron sembrar las ventas de la demo: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  // BR-22, BR-23: la demo arranca con las alertas que ya le corresponden (platos
  // bajo el margen mínimo, ingredientes en su mínimo). Sin correo: nadie lo espera
  // al sembrar y el SMTP puede no estar disponible. Es idempotente (BR-24).
  const evaluator = createAlertEvaluator({
    alerts: createPrismaAlertRepository(getClient),
    dishes: repositories.dishes,
    ingredients: repositories.ingredients,
    inventory: createPrismaInventoryRepository(getClient),
    settings: repositories.settings,
    notifier: null,
  });
  // Solo los platos e ingredientes de la demo: la base puede traer otros datos que no son de la semilla.
  const demoDishes = new Set<string>(DEMO_DISHES.map((dish) => dish.name));
  const demoIngredients = new Set<string>(DEMO_INGREDIENTS.map((ingredient) => ingredient.name));
  const initialAlerts = [];
  for (const dish of await repositories.dishes.list({})) {
    if (demoDishes.has(dish.name)) initialAlerts.push(...(await evaluator.evaluateDish(dish.id)));
  }
  for (const entry of await createPrismaInventoryRepository(getClient).listStock()) {
    if (demoIngredients.has(entry.ingredient.name)) {
      initialAlerts.push(...(await evaluator.evaluateStock(entry.ingredient.id)));
    }
  }
  log(`Alertas iniciales: ${initialAlerts.length} nuevas (margen bajo y stock bajo).`);
  if (sales !== null) {
    log(
      `Ventas de la demo: ${sales.orders} órdenes, ${sales.invoices} facturas (${sales.voided} anuladas), ` +
        `${sales.lostLines} líneas perdidas y ${sales.openOrders} órdenes abiertas hoy.`,
    );
  }
  log(
    `Demo "Taberna El Olivar": ${summary.users} usuarios, ${summary.ingredients} ingredientes, ` +
      `${summary.purchases} compras, ${summary.dishes} platos, ${summary.employees} empleados, ` +
      `${summary.workLogs} jornadas y ${summary.fixedExpenses} gastos fijos nuevos.`,
  );
  return summary;
}

/**
 * Lo que hace el contenedor tras migrar: crea el primer ADMIN si hay
 * variables y no existe, y siembra la demo solo con `SEED_DEMO=true`.
 */
export async function bootstrapDatabase(
  getClient: () => PrismaClient,
  env: Environment,
  log: (message: string) => void = console.log,
): Promise<void> {
  if (isEnabled(env.SEED_DEMO)) {
    await seedDemoOnDatabase(getClient, env, log);
    return;
  }
  await createAdminOnly(getClient, env, log);
}

/** Crea solo el ADMIN si no existe (db:create-admin y el arranque sin demo). */
export async function createAdminOnly(
  getClient: () => PrismaClient,
  env: Environment,
  log: (message: string) => void = console.log,
): Promise<void> {
  const [admin] = demoUsersFromEnv(env, { warn: log, allRoles: false });
  if (!admin) {
    log("No se crea el administrador (revisa SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD).");
    return;
  }
  const { created } = await ensureAdmin(createPrismaUserRepository(getClient), admin);
  if (created) logGenerated(log)(admin);
  log(
    created
      ? `Administrador creado: ${admin.email}`
      : `El administrador ${admin.email} ya existe; no se cambió nada.`,
  );
}
