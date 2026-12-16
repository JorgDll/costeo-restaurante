import {
  fixedExpenseCreateSchema,
  fixedExpenseListQuerySchema,
  fixedExpenseUpdateSchema,
} from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { requirePermission } from "../../middleware/auth";
import {
  createFixedExpense,
  type FixedExpenseServiceDeps,
  listFixedExpenses,
  updateFixedExpense,
} from "./service";

const idParamSchema = z.object({ id: z.uuid({ error: "Debe ser un UUID válido." }) });

/**
 * Gastos fijos: módulo `fixed_expenses`, solo ADMIN (BR-42). El router solo
 * valida con Zod y delega; el aporte mensual lo calcula `domain/opex` (BR-30).
 */
export function createFixedExpensesRouter(
  deps: FixedExpenseServiceDeps & { requireAuth: RequestHandler },
): Router {
  const router = Router();
  router.use(deps.requireAuth);
  const service: FixedExpenseServiceDeps = { fixedExpenses: deps.fixedExpenses, clock: deps.clock };

  router.get("/", requirePermission("fixed_expenses", "read"), async (req, res) => {
    res.json(await listFixedExpenses(service, fixedExpenseListQuerySchema.parse(req.query)));
  });

  router.post("/", requirePermission("fixed_expenses", "write"), async (req, res) => {
    const input = fixedExpenseCreateSchema.parse(req.body);
    res.status(201).json(await createFixedExpense(service, input));
  });

  router.patch("/:id", requirePermission("fixed_expenses", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = fixedExpenseUpdateSchema.parse(req.body);
    res.json(await updateFixedExpense(service, id, input));
  });

  return router;
}
