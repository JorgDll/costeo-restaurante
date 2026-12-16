import { alertListQuerySchema } from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import type { AlertRepository } from "./repository";
import { countActiveAlerts, listAlerts } from "./service";

/**
 * Alertas: ADMIN las ve todas; INVENTARIO solo las de stock; RRHH, ninguna
 * (BR-42). El servicio recorta por rol, así que `/alerts/count` siempre
 * coincide con las activas que `/alerts` le muestra (AC-S2-07). Las alertas no
 * se crean ni se editan a mano: las genera y las resuelve el sistema.
 */
export function createAlertsRouter(deps: {
  alerts: AlertRepository;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("alerts", "read"), async (req, res) => {
    const query = alertListQuerySchema.parse(req.query);
    res.json(await listAlerts(deps.alerts, authenticatedActor(req).role, query));
  });

  router.get("/count", requirePermission("alerts", "read"), async (req, res) => {
    res.json(await countActiveAlerts(deps.alerts, authenticatedActor(req).role));
  });

  return router;
}
