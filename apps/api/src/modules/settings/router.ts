import { settingsUpdateSchema } from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { requirePermission } from "../../middleware/auth";
import type { SettingsRepository } from "./repository";

/** Configuración: solo ADMIN (BR-42), con las reglas BR-18, BR-29 y BR-34 en el esquema Zod. */
export function createSettingsRouter(deps: {
  settings: SettingsRepository;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("users_settings", "read"), async (_req, res) => {
    res.json(await deps.settings.get());
  });

  router.put("/", requirePermission("users_settings", "write"), async (req, res) => {
    const input = settingsUpdateSchema.parse(req.body);
    res.json(await deps.settings.update(input));
  });

  return router;
}
