import type { Env } from "./config/env";
import { getPrisma } from "./lib/prisma";
import {
  createPrismaSettingsRepository,
  type SettingsRepository,
} from "./modules/settings/repository";
import { createPrismaUserRepository, type UserRepository } from "./modules/users/repository";

/**
 * Dependencias de datos de la app. `createApp` las recibe para que las pruebas
 * inyecten repositorios en memoria y corran sin PostgreSQL (docs/TESTS.md).
 */
export interface AppDeps {
  users: UserRepository;
  settings: SettingsRepository;
}

/** Repositorios reales sobre Prisma; el cliente se crea al primer uso. */
export function createPrismaDeps(env: Env): AppDeps {
  return {
    users: createPrismaUserRepository(getPrisma),
    settings: createPrismaSettingsRepository(getPrisma, env.smtp.alertEmailTo),
  };
}
