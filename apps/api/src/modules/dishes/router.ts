import {
  dishCreateSchema,
  dishListQuerySchema,
  dishUpdateSchema,
  recipeReplaceSchema,
} from "@costeo/shared";
import { type Request, type RequestHandler, Router } from "express";
import { z } from "zod";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import {
  createDish,
  type DishServiceDeps,
  getDish,
  listDishes,
  replaceRecipe,
  updateDish,
} from "./service";

const idParamSchema = z.object({ id: z.uuid({ error: "Debe ser un UUID válido." }) });

/**
 * Platos y recetas. El router solo valida con Zod y delega en el servicio;
 * el costo y el margen los deriva el dominio con los precios vigentes (BR-14).
 *
 * Permisos (BR-42): leer platos exige `dish_cost` (ADMIN e INVENTARIO); crear
 * un plato o editar su precio o su estado, `sale_pricing` (solo ADMIN); la
 * receta, `recipes` (ADMIN e INVENTARIO). El servicio recorta la respuesta
 * según el rol (AC-AUTH-04).
 */
export function createDishesRouter(
  deps: DishServiceDeps & { requireAuth: RequestHandler },
): Router {
  const router = Router();
  router.use(deps.requireAuth);
  const service: DishServiceDeps = {
    dishes: deps.dishes,
    ingredients: deps.ingredients,
    settings: deps.settings,
  };
  const viewer = (req: Request) => authenticatedActor(req).role;

  router.get("/", requirePermission("dish_cost", "read"), async (req, res) => {
    const query = dishListQuerySchema.parse(req.query);
    res.json(await listDishes(service, viewer(req), query));
  });

  router.post("/", requirePermission("sale_pricing", "write"), async (req, res) => {
    const input = dishCreateSchema.parse(req.body);
    res.status(201).json(await createDish(service, viewer(req), input));
  });

  router.get("/:id", requirePermission("dish_cost", "read"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(await getDish(service, viewer(req), id));
  });

  router.patch("/:id", requirePermission("sale_pricing", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = dishUpdateSchema.parse(req.body);
    res.json(await updateDish(service, viewer(req), id, input));
  });

  router.put("/:id/recipe", requirePermission("recipes", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = recipeReplaceSchema.parse(req.body);
    res.json(await replaceRecipe(service, viewer(req), id, input));
  });

  return router;
}
