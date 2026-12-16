import { settingsUpdateSchema } from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { requirePermission } from "../../middleware/auth";
import { describeErrorForLog } from "../../middleware/errors";
import type { SettingsEvents } from "./events";
import type { SettingsRepository } from "./repository";

/** Configuración: solo ADMIN (BR-42), con las reglas BR-18, BR-29 y BR-34 en el esquema Zod. */
export function createSettingsRouter(deps: {
  settings: SettingsRepository;
  /** Punto de extensión: las alertas de margen se reevalúan si cambia el mínimo (BR-18, BR-22). */
  events?: SettingsEvents | undefined;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("users_settings", "read"), async (_req, res) => {
    res.json(await deps.settings.get());
  });

  router.put("/", requirePermission("users_settings", "write"), async (req, res) => {
    const input = settingsUpdateSchema.parse(req.body);
    const updated = await deps.settings.update(input);
    try {
      await deps.events?.onSettingsUpdated?.({
        minMarginChanged: input.minMarginPct !== undefined,
      });
    } catch (error) {
      console.error(
        "[settings] onSettingsUpdated falló tras el commit:",
        describeErrorForLog(error),
      );
    }
    res.json(updated);
  });

  return router;
}
