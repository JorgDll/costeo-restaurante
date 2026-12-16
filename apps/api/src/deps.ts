import type { Env } from "./config/env";
import type { Clock } from "./lib/clock";
import { getPrisma } from "./lib/prisma";
import { createPrismaDishRepository, type DishRepository } from "./modules/dishes/repository";
import {
  createPrismaEmployeeRepository,
  type EmployeeRepository,
} from "./modules/employees/repository";
import {
  createPrismaFixedExpenseRepository,
  type FixedExpenseRepository,
} from "./modules/fixed-expenses/repository";
import type { IngredientEvents } from "./modules/ingredients/events";
import {
  createPrismaIngredientRepository,
  type IngredientRepository,
} from "./modules/ingredients/repository";
import type { InventoryEvents } from "./modules/inventory/events";
import {
  createPrismaInventoryRepository,
  type InventoryRepository,
} from "./modules/inventory/repository";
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
  ingredients: IngredientRepository;
  dishes: DishRepository;
  inventory: InventoryRepository;
  /**
   * Empleados y jornadas (S3). Opcional: si falta, `createApp` usa Prisma, así las
   * pruebas de BD de otros módulos no tienen que declararlo.
   */
  employees?: EmployeeRepository;
  /** Gastos fijos (S3). Opcional por la misma razón que `employees`. */
  fixedExpenses?: FixedExpenseRepository;
  /** Reloj de la app; por defecto el del sistema. Las pruebas lo fijan (BR-27). */
  clock?: Clock;
  /**
   * Puntos de extensión opcionales del módulo de ingredientes: las tareas de
   * alertas (O2) lo engancha (los platos ya van incluidos en `createApp`) para reevaluar tras cada escritura.
   */
  ingredientEvents?: IngredientEvents;
  /** Punto de extensión del inventario: `alertas` reevalúa el stock tras cada movimiento (BR-23). */
  inventoryEvents?: InventoryEvents;
}

/** Repositorios reales sobre Prisma; el cliente se crea al primer uso. */
export function createPrismaDeps(env: Env): AppDeps {
  return {
    users: createPrismaUserRepository(getPrisma),
    settings: createPrismaSettingsRepository(getPrisma, env.smtp.alertEmailTo),
    ingredients: createPrismaIngredientRepository(getPrisma),
    dishes: createPrismaDishRepository(getPrisma),
    inventory: createPrismaInventoryRepository(getPrisma),
    employees: createPrismaEmployeeRepository(getPrisma),
    fixedExpenses: createPrismaFixedExpenseRepository(getPrisma),
  };
}
