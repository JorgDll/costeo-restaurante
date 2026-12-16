import { ROLES } from "@costeo/shared";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Env } from "./config/env";
import { type AppDeps, createPrismaDeps } from "./deps";
import { getPrisma } from "./lib/prisma";
import { requireAuth } from "./middleware/auth";
import { errorHandler } from "./middleware/errors";
import { createLoginRateLimiter, type LoginRateLimitOptions } from "./middleware/rate-limit";
import { createAlertsModule } from "./modules/alerts/module";
import { createAlertsRouter } from "./modules/alerts/router";
import { createAuthRouter } from "./modules/auth/router";
import { createDishRecalculationEvents } from "./modules/dishes/events";
import { createDishesRouter } from "./modules/dishes/router";
import {
  createEmployeesRouter,
  createPayrollRouter,
  createWorkLogsRouter,
} from "./modules/employees/router";
import { createFixedExpensesRouter } from "./modules/fixed-expenses/router";
import { healthRouter } from "./modules/health/router";
import { createIngredientsRouter, createWasteReferencesRouter } from "./modules/ingredients/router";
import { createInventoryRouter } from "./modules/inventory/router";
import { createPrismaOrderRepository } from "./modules/orders/repository";
import {
  createInvoicesRouter,
  createLossReportRouter,
  createOrdersRouter,
} from "./modules/orders/router";
import { createPrismaReportRepository } from "./modules/reports/repository";
import { createReportsRouter } from "./modules/reports/router";
import { createSettingsRouter } from "./modules/settings/router";
import { createUsersRouter } from "./modules/users/router";
import { mountStaticWeb } from "./server/static-web";

/**
 * Arma la app Express pura, sin arrancar el servidor: testeable con Supertest.
 * `deps` son los repositorios de datos; si no se pasan se usa Prisma. Las
 * pruebas inyectan repositorios en memoria y no necesitan PostgreSQL.
 */
export interface AppOptions {
  /** Límite de intentos de login; `false` lo desactiva (pruebas). */
  loginRateLimit?: LoginRateLimitOptions | false;
  /** Sirve el build de la SPA desde Express (producción / contenedor). */
  serveWeb?: boolean;
}

export function createApp(
  env: Env,
  deps: AppDeps = createPrismaDeps(env),
  options: AppOptions = {},
): Express {
  const app = express();

  // Confianza en el proxy de reenvío (Nginx Proxy Manager en el homelab):
  // sin esto `req.ip` sería la IP del proxy y el límite de login (BR-44)
  // bloquearía a todos los usuarios a la vez. Ver docs/ARCHITECTURE.md §6.
  app.set("trust proxy", env.trustProxy);

  // Roles compartidos con la web (BR-41), usados en runtime: así el bundle
  // empaqueta @costeo/shared y dist/server.js no importa el TS del paquete (refs #1).
  app.locals.roles = ROLES;

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins }));
  app.use(express.json());

  // Rutas de los módulos (cada módulo aporta su router en modules/<modulo>/).
  // Todo es protegido salvo /health y /auth/login: cada router privado aplica
  // `authenticate` y luego `requirePermission(<módulo BR-42>, ...)` por endpoint.
  const authenticate = requireAuth(deps.users, env.jwtSecret);
  app.use("/api/v1", healthRouter);
  app.use(
    "/api/v1/auth",
    createAuthRouter({
      users: deps.users,
      env,
      requireAuth: authenticate,
      loginLimiter: createLoginRateLimiter(options.loginRateLimit),
    }),
  );
  app.use("/api/v1/users", createUsersRouter({ users: deps.users, requireAuth: authenticate }));
  // Alertas (S2): los suscriptores se enganchan a ingredientes, inventario, platos y configuración.
  const alertsModule = createAlertsModule(env, deps);
  app.use(
    "/api/v1/settings",
    createSettingsRouter({
      settings: deps.settings,
      events: alertsModule.settingsEvents,
      requireAuth: authenticate,
    }),
  );
  const dishDeps = {
    dishes: deps.dishes,
    ingredients: deps.ingredients,
    settings: deps.settings,
  };
  app.use(
    "/api/v1/ingredients",
    createIngredientsRouter({
      ingredients: deps.ingredients,
      // BR-15: los platos informan su costo recalculado; BR-22 y BR-23: las alertas se suman.
      events: alertsModule.ingredientEvents(createDishRecalculationEvents(dishDeps)),
      requireAuth: authenticate,
    }),
  );
  app.use(
    "/api/v1/inventory",
    createInventoryRouter({
      inventory: deps.inventory,
      events: alertsModule.inventoryEvents,
      requireAuth: authenticate,
    }),
  );
  app.use(
    "/api/v1/dishes",
    createDishesRouter({ ...dishDeps, events: alertsModule.dishEvents, requireAuth: authenticate }),
  );
  app.use(
    "/api/v1/alerts",
    createAlertsRouter({ alerts: alertsModule.repository, requireAuth: authenticate }),
  );
  app.use("/api/v1/waste-references", createWasteReferencesRouter({ requireAuth: authenticate }));

  // RRHH (S3): empleados, jornadas y planilla (módulo `hr`, BR-42).
  const hrDeps = {
    employees: deps.employees,
    clock: deps.clock,
    requireAuth: authenticate,
  };
  app.use("/api/v1/employees", createEmployeesRouter(hrDeps));
  app.use("/api/v1/work-logs", createWorkLogsRouter(hrDeps));
  app.use("/api/v1/payroll", createPayrollRouter({ ...hrDeps, settings: deps.settings }));
  // Gastos fijos (S3): solo ADMIN (módulo `fixed_expenses`, BR-42).
  app.use(
    "/api/v1/fixed-expenses",
    createFixedExpensesRouter({
      fixedExpenses: deps.fixedExpenses,
      clock: deps.clock,
      requireAuth: authenticate,
    }),
  );

  // Órdenes, cocina y facturación simulada (S4): módulos `orders`, `kitchen`,
  // `invoicing` y el reporte de pérdidas de `dashboard_reports` (BR-42).
  const orderDeps = {
    orders: deps.orders ?? createPrismaOrderRepository(getPrisma),
    dishes: deps.dishes,
    ingredients: deps.ingredients,
    settings: deps.settings,
    inventory: deps.inventory,
    // BR-23: la SALIDA_PREPARACION reevalúa las alertas de stock, como un movimiento manual.
    inventoryEvents: alertsModule.inventoryEvents,
    clock: deps.clock,
    requireAuth: authenticate,
  };
  app.use("/api/v1/orders", createOrdersRouter(orderDeps));
  app.use("/api/v1/invoices", createInvoicesRouter(orderDeps));
  app.use("/api/v1/reports/losses", createLossReportRouter(orderDeps));

  // Reportes (S4): costo operativo, rentabilidad, dashboard y exportación (`dashboard_reports`).
  app.use(
    "/api/v1/reports",
    createReportsRouter({
      reports: deps.reports ?? createPrismaReportRepository(getPrisma),
      employees: deps.employees,
      fixedExpenses: deps.fixedExpenses,
      settings: deps.settings,
      orders: orderDeps.orders,
      alerts: alertsModule.repository,
      clock: deps.clock,
      requireAuth: authenticate,
    }),
  );

  // En producción la misma imagen sirve el build de la SPA (una sola imagen
  // para API y web, ADR 3). El build no existe en desarrollo: entonces la
  // web la sirve el dev server de Vite y aquí no se monta nada.
  if (options.serveWeb !== false) {
    mountStaticWeb(app, { distPath: env.webDistPath });
  }

  // 404 con el formato de errores de docs/API.md.
  app.use((req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: `Ruta no encontrada: ${req.method} ${req.path}` },
    });
  });

  app.use(errorHandler);
  return app;
}
