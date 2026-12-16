import {
  filterAlertsForRole,
  inventoryListQuerySchema,
  movementCreateSchema,
} from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import type { InventoryEvents } from "./events";
import type { InventoryRepository } from "./repository";
import { getKardex, listInventory, registerManualMovement } from "./service";

const ingredientParamSchema = z.object({
  ingredientId: z.uuid({ error: "Debe ser un UUID válido." }),
});
const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Inventario: ADMIN e INVENTARIO (fila "Ingredientes, compras, inventario" de
 * BR-42). El router solo valida con Zod y delega en el servicio.
 */
export function createInventoryRouter(deps: {
  inventory: InventoryRepository;
  /** Punto de extensión opcional para las alertas de stock (BR-23). */
  events?: InventoryEvents | undefined;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);
  const serviceDeps = { inventory: deps.inventory, events: deps.events };

  router.get("/", requirePermission("ingredients_inventory", "read"), async (req, res) => {
    const query = inventoryListQuerySchema.parse(req.query);
    res.json(await listInventory(serviceDeps, query));
  });

  // Antes de `/:ingredientId/movements`: son rutas distintas por método, pero así queda claro el orden.
  router.post(
    "/movements",
    requirePermission("ingredients_inventory", "write"),
    async (req, res) => {
      const input = movementCreateSchema.parse(req.body);
      const actor = authenticatedActor(req);
      const registration = await registerManualMovement(serviceDeps, actor.id, input);
      // BR-42, defensa en profundidad: solo las alertas que el rol puede ver.
      res.status(201).json({
        ...registration,
        alertsTriggered: filterAlertsForRole(actor.role, registration.alertsTriggered),
      });
    },
  );

  router.get(
    "/:ingredientId/movements",
    requirePermission("ingredients_inventory", "read"),
    async (req, res) => {
      const { ingredientId } = ingredientParamSchema.parse(req.params);
      const { page, pageSize } = pageQuerySchema.parse(req.query);
      res.json(await getKardex(serviceDeps, ingredientId, page, pageSize));
    },
  );

  return router;
}
