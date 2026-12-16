import type { Env } from "./config/env";
import { type Clock, systemClock } from "./lib/clock";
import { getPrisma } from "./lib/prisma";
import type { AlertNotifier } from "./modules/alerts/notifier";
import { type AlertRepository, createPrismaAlertRepository } from "./modules/alerts/repository";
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
import { createPrismaOrderRepository, type OrderRepository } from "./modules/orders/repository";
import { createPrismaReportRepository, type ReportRepository } from "./modules/reports/repository";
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
  /** Empleados y jornadas (S3). */
  employees: EmployeeRepository;
  /** Gastos fijos (S3). */
  fixedExpenses: FixedExpenseRepository;
  /** Reloj de la app (día de Panamá, BR-27). Las pruebas lo fijan. */
  clock: Clock;
  /**
   * Alertas de margen y stock (S2, BR-22 a BR-25). Si falta, no se evalúan alertas
   * (pruebas de otros módulos con repositorios en memoria); `createPrismaDeps` lo incluye.
   */
  alerts?: AlertRepository;
  /** Notificador de correo de las alertas; por defecto SMTP con las variables de entorno (BR-25). */
  alertNotifier?: AlertNotifier;
  /**
   * Órdenes, facturas y pérdidas (S4). Si falta, `createApp` usa Prisma: así las
   * pruebas de BD de otros módulos no tienen que declararlo.
   */
  orders?: OrderRepository;
  /** Lecturas de los reportes (S4); si falta, `createApp` usa Prisma (como `orders`). */
  reports?: ReportRepository;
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
    clock: systemClock,
    alerts: createPrismaAlertRepository(getPrisma),
    orders: createPrismaOrderRepository(getPrisma),
    reports: createPrismaReportRepository(getPrisma),
  };
}
