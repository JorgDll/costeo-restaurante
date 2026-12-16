import {
  filterAlertsForRole,
  ingredientCreateSchema,
  ingredientUpdateSchema,
  purchaseCreateSchema,
  WASTE_REFERENCES,
} from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import type { IngredientEvents } from "./events";
import type { IngredientRepository } from "./repository";
import {
  createIngredient,
  deleteIngredient,
  getIngredient,
  listIngredients,
  listPurchases,
  registerPurchase,
  updateIngredient,
} from "./service";

const idParamSchema = z.object({ id: z.uuid({ error: "Debe ser un UUID válido." }) });
const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Ingredientes y compras: ADMIN e INVENTARIO (fila "Ingredientes, compras,
 * inventario" de BR-42). El router solo valida con Zod y delega en el servicio;
 * las reglas de cálculo viven en `domain/costing` y las de datos en el servicio.
 */
export function createIngredientsRouter(deps: {
  ingredients: IngredientRepository;
  /** Puntos de extensión opcionales para alertas y recálculo (O2). */
  events?: IngredientEvents;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("ingredients_inventory", "read"), async (req, res) => {
    const { page, pageSize } = pageQuerySchema.parse(req.query);
    res.json(await listIngredients(deps.ingredients, page, pageSize));
  });

  router.post("/", requirePermission("ingredients_inventory", "write"), async (req, res) => {
    const input = ingredientCreateSchema.parse(req.body);
    const created = await createIngredient(deps.ingredients, input);
    const outcome = await deps.events?.onIngredientCreated?.({ ingredientId: created.id });
    // BR-42: INVENTARIO no se entera de las alertas de margen.
    res.status(201).json({
      ...created,
      alertsTriggered: filterAlertsForRole(
        authenticatedActor(req).role,
        outcome?.alertsTriggered ?? [],
      ),
    });
  });

  router.get("/:id", requirePermission("ingredients_inventory", "read"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(await getIngredient(deps.ingredients, id));
  });

  router.patch("/:id", requirePermission("ingredients_inventory", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = ingredientUpdateSchema.parse(req.body);
    const updated = await updateIngredient(deps.ingredients, deps.events, id, input);
    // BR-42: INVENTARIO no se entera de las alertas de margen.
    res.json({
      ...updated,
      alertsTriggered: filterAlertsForRole(authenticatedActor(req).role, updated.alertsTriggered),
    });
  });

  router.delete("/:id", requirePermission("ingredients_inventory", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    await deleteIngredient(deps.ingredients, id);
    res.status(204).send();
  });

  router.get(
    "/:id/purchases",
    requirePermission("ingredients_inventory", "read"),
    async (req, res) => {
      const { id } = idParamSchema.parse(req.params);
      const { page, pageSize } = pageQuerySchema.parse(req.query);
      res.json(await listPurchases(deps.ingredients, id, page, pageSize));
    },
  );

  router.post(
    "/:id/purchases",
    requirePermission("ingredients_inventory", "write"),
    async (req, res) => {
      const { id } = idParamSchema.parse(req.params);
      const input = purchaseCreateSchema.parse(req.body);
      // `requireAuth` (router.use) ya garantizó el actor; el guard tipado vive
      // una sola vez en `authenticatedActor` (refs #6).
      const actor = authenticatedActor(req);
      const registered = await registerPurchase(deps.ingredients, deps.events, id, actor.id, input);
      // BR-42: INVENTARIO no se entera de las alertas de margen.
      res.status(201).json({
        ...registered,
        alertsTriggered: filterAlertsForRole(actor.role, registered.alertsTriggered),
      });
    },
  );

  return router;
}

/** Catálogo de merma de referencia para el formulario (docs/MERMA.md, BR-11). */
export function createWasteReferencesRouter(deps: { requireAuth: RequestHandler }): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("ingredients_inventory", "read"), (_req, res) => {
    res.json({ data: WASTE_REFERENCES });
  });

  return router;
}
