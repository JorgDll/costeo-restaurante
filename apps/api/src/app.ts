import { ROLES } from "@costeo/shared";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Env } from "./config/env";
import { errorHandler } from "./middleware/errors";
import { healthRouter } from "./modules/health/router";

/** Arma la app Express pura, sin arrancar el servidor: testeable con Supertest. */
export function createApp(env: Env): Express {
  const app = express();

  // Roles compartidos con la web (BR-41), usados en runtime: así el bundle
  // empaqueta @costeo/shared y dist/server.js no importa el TS del paquete
  // (refs #1). La autorización por rol llega con la tarea `auth-roles`.
  app.locals.roles = ROLES;

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins }));
  app.use(express.json());

  // Rutas de los módulos (cada módulo aporta su router en modules/<modulo>/).
  app.use("/api/v1", healthRouter);

  // 404 con el formato de errores de docs/API.md.
  app.use((req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: `Ruta no encontrada: ${req.method} ${req.path}` },
    });
  });

  app.use(errorHandler);
  return app;
}
