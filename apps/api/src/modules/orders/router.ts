import {
  invoiceListQuerySchema,
  invoiceVoidSchema,
  lineLossSchema,
  lossReportQuerySchema,
  orderAddLinesSchema,
  orderCreateSchema,
  orderListQuerySchema,
  sendToKitchenSchema,
} from "@costeo/shared";
import { type Request, type RequestHandler, Router } from "express";
import { z } from "zod";
import { authenticatedActor, requirePermission } from "../../middleware/auth";
import {
  addOrderLines,
  cancelLine,
  createOrder,
  getInvoice,
  getOrder,
  issueInvoice,
  listInvoices,
  listOrders,
  lossReport,
  markLineLost,
  type OrderServiceDeps,
  sendToKitchen,
  voidInvoice,
} from "./service";

const numberParam = z.coerce
  .number({ error: "Debe ser un número de orden." })
  .int({ error: "Debe ser un número entero." })
  .positive({ error: "Debe ser un número positivo." })
  .max(2_147_483_647, { error: "Número fuera de rango." });
const orderParamSchema = z.object({ number: numberParam });
const lineParamSchema = z.object({
  number: numberParam,
  lineId: z.uuid({ error: "Debe ser un UUID válido." }),
});

type Deps = OrderServiceDeps & { requireAuth: RequestHandler };

const viewer = (req: Request) => authenticatedActor(req).role;

/**
 * Órdenes y cocina (BR-21a, BR-42). Tomar, ampliar y cancelar es del módulo
 * `orders` (solo ADMIN); ver las órdenes, pasar a cocina y marcar pérdida, de
 * `kitchen` (ADMIN e INVENTARIO); facturar, de `invoicing` (solo ADMIN). La
 * autorización va antes de validar parámetros (BR-43).
 */
export function createOrdersRouter(deps: Deps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("kitchen", "read"), async (req, res) => {
    const query = orderListQuerySchema.parse(req.query);
    res.json(await listOrders(deps, viewer(req), query));
  });

  router.post("/", requirePermission("orders", "write"), async (req, res) => {
    const input = orderCreateSchema.parse(req.body);
    res.status(201).json(await createOrder(deps, viewer(req), authenticatedActor(req).id, input));
  });

  router.get("/:number", requirePermission("kitchen", "read"), async (req, res) => {
    const { number } = orderParamSchema.parse(req.params);
    res.json(await getOrder(deps, viewer(req), number));
  });

  router.post("/:number/lines", requirePermission("orders", "write"), async (req, res) => {
    const { number } = orderParamSchema.parse(req.params);
    const input = orderAddLinesSchema.parse(req.body);
    res.status(201).json(await addOrderLines(deps, viewer(req), number, input));
  });

  router.post(
    "/:number/send-to-kitchen",
    requirePermission("kitchen", "write"),
    async (req, res) => {
      const { number } = orderParamSchema.parse(req.params);
      const input = sendToKitchenSchema.parse(req.body ?? {});
      res.json(await sendToKitchen(deps, viewer(req), authenticatedActor(req).id, number, input));
    },
  );

  router.post(
    "/:number/lines/:lineId/cancel",
    requirePermission("orders", "write"),
    async (req, res) => {
      const { number, lineId } = lineParamSchema.parse(req.params);
      res.json(await cancelLine(deps, viewer(req), number, lineId));
    },
  );

  router.post(
    "/:number/lines/:lineId/loss",
    requirePermission("kitchen", "write"),
    async (req, res) => {
      const { number, lineId } = lineParamSchema.parse(req.params);
      const input = lineLossSchema.parse(req.body);
      res.json(await markLineLost(deps, viewer(req), number, lineId, input));
    },
  );

  router.post("/:number/invoice", requirePermission("invoicing", "write"), async (req, res) => {
    const { number } = orderParamSchema.parse(req.params);
    res.status(201).json(await issueInvoice(deps, authenticatedActor(req).id, number));
  });

  return router;
}

/** Facturas simuladas (BR-34, BR-37): solo ADMIN (`invoicing`). */
export function createInvoicesRouter(deps: Deps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("invoicing", "read"), async (req, res) => {
    res.json(await listInvoices(deps, invoiceListQuerySchema.parse(req.query)));
  });

  router.get("/:number", requirePermission("invoicing", "read"), async (req, res) => {
    const { number } = orderParamSchema.parse(req.params);
    res.json(await getInvoice(deps, number));
  });

  router.post("/:number/void", requirePermission("invoicing", "write"), async (req, res) => {
    const { number } = orderParamSchema.parse(req.params);
    const { reason } = invoiceVoidSchema.parse(req.body);
    res.json(await voidInvoice(deps, number, reason));
  });

  return router;
}

/** GET /reports/losses (BR-38b): dashboard y reportes, solo ADMIN (`dashboard_reports`). */
export function createLossReportRouter(deps: Deps): Router {
  const router = Router();
  router.use(deps.requireAuth);
  router.get("/", requirePermission("dashboard_reports", "read"), async (req, res) => {
    res.json(await lossReport(deps, lossReportQuerySchema.parse(req.query)));
  });
  return router;
}
