import type { PrismaClient } from "../../generated/prisma/client";
import { createPrismaDishRepository } from "../modules/dishes/repository";
import { createPrismaIngredientRepository } from "../modules/ingredients/repository";
import { createPrismaSettingsRepository } from "../modules/settings/repository";
import { createPrismaUserRepository } from "../modules/users/repository";
import { ensureAdmin } from "../modules/users/service";
import { type DemoSeedSummary, type DemoUserInput, seedDemo } from "./demo";
import { createPrismaDemoPayrollRepository } from "./payroll";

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

/**
 * Usuarios de la demo a partir del entorno: el ADMIN de `SEED_ADMIN_*` y,
 * si traen contraseña, un INVENTARIO y un RRHH (`SEED_INVENTARIO_*`,
 * `SEED_RRHH_*`). Un usuario sin contraseña válida se omite y se avisa.
 */
export function demoUsersFromEnv(
  env: Environment,
  warn: (message: string) => void = () => undefined,
): DemoUserInput[] {
  const users: DemoUserInput[] = [];
  const add = (
    role: DemoUserInput["role"],
    fullName: string,
    email: string | undefined,
    password: string | undefined,
    variable: string,
  ) => {
    const cleanEmail = (email ?? "").trim();
    if (cleanEmail === "" || (password ?? "").length < MIN_PASSWORD_LENGTH) {
      warn(
        `Sin usuario ${role} en la demo: define ${variable}_EMAIL y ${variable}_PASSWORD (mínimo ${MIN_PASSWORD_LENGTH} caracteres).`,
      );
      return;
    }
    users.push({ role, fullName, email: cleanEmail, password: password as string });
  };
  add("ADMIN", "Administrador Demo", env.SEED_ADMIN_EMAIL, env.SEED_ADMIN_PASSWORD, "SEED_ADMIN");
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

/** Siembra la demo completa sobre PostgreSQL. */
export async function seedDemoOnDatabase(
  getClient: () => PrismaClient,
  env: Environment,
  log: (message: string) => void = console.log,
): Promise<DemoSeedSummary> {
  const users = demoUsersFromEnv(env, log);
  const alertEmail = env.ALERT_EMAIL_TO ?? "admin@demo.local";
  const summary = await seedDemo(
    {
      users: createPrismaUserRepository(getClient),
      ingredients: createPrismaIngredientRepository(getClient),
      dishes: createPrismaDishRepository(getClient),
      settings: createPrismaSettingsRepository(getClient, alertEmail),
      payroll: createPrismaDemoPayrollRepository(getClient),
    },
    { users },
  );
  log(
    `Demo "Fonda La Tinaja": ${summary.users} usuarios, ${summary.ingredients} ingredientes, ` +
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
  const email = env.SEED_ADMIN_EMAIL?.trim() ?? "";
  const password = env.SEED_ADMIN_PASSWORD ?? "";
  if (email === "" || password.length < MIN_PASSWORD_LENGTH) {
    log("Sin SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD válidos: no se crea el administrador.");
    return;
  }
  const { created } = await ensureAdmin(createPrismaUserRepository(getClient), {
    email,
    password,
    fullName: "Administrador Demo",
  });
  log(
    created
      ? `Administrador creado: ${email}`
      : `El administrador ${email} ya existe; no se cambió nada.`,
  );
}
