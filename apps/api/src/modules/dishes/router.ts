import {
  dishCreateSchema,
  dishListQuerySchema,
  dishUpdateSchema,
  recipeReplaceSchema,
} from "@costeo/shared";
import { type Request, type RequestHandler, Router } from "express";
import { z } from "zod";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import { describeErrorForLog } from "../../middleware/errors";
import type { DishChange, DishEvents } from "./events";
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
  deps: DishServiceDeps & { requireAuth: RequestHandler; events?: DishEvents | undefined },
): Router {
  const router = Router();
  router.use(deps.requireAuth);
  const service: DishServiceDeps = {
    dishes: deps.dishes,
    ingredients: deps.ingredients,
    settings: deps.settings,
  };
  const viewer = (req: Request) => authenticatedActor(req).role;
  /** Tras guardar: el suscriptor (alertas de margen, BR-22) no puede romper una escritura ya confirmada. */
  const notify = async (dishId: string, changes: readonly DishChange[]) => {
    if (changes.length === 0) return;
    try {
      await deps.events?.onDishChanged?.({ dishId, changes });
    } catch (error) {
      console.error("[dishes] onDishChanged falló tras el commit:", describeErrorForLog(error));
    }
  };

  router.get("/", requirePermission("dish_cost", "read"), async (req, res) => {
    const query = dishListQuerySchema.parse(req.query);
    res.json(await listDishes(service, viewer(req), query));
  });

  router.post("/", requirePermission("sale_pricing", "write"), async (req, res) => {
    const input = dishCreateSchema.parse(req.body);
    const dish = await createDish(service, viewer(req), input);
    // Nace inactivo y sin receta (BR-12): la evaluación no activa nada, pero queda uniforme.
    await notify(dish.id, ["created"]);
    res.status(201).json(dish);
  });

  router.get("/:id", requirePermission("dish_cost", "read"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(await getDish(service, viewer(req), id));
  });

  router.patch("/:id", requirePermission("sale_pricing", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = dishUpdateSchema.parse(req.body);
    const dish = await updateDish(service, viewer(req), id, input);
    await notify(id, [
      ...(input.salePrice === undefined ? [] : (["salePrice"] as const)),
      ...(input.active === undefined ? [] : (["active"] as const)),
    ]);
    res.json(dish);
  });

  router.put("/:id/recipe", requirePermission("recipes", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = recipeReplaceSchema.parse(req.body);
    const dish = await replaceRecipe(service, viewer(req), id, input);
    await notify(id, ["recipe"]);
    res.json(dish);
  });

  return router;
}
