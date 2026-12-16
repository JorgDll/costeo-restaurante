import {
  type ExportFormat,
  operatingCostExportQuerySchema,
  profitabilityExportQuerySchema,
  profitabilityQuerySchema,
  reportMonthQuerySchema,
} from "@costeo/shared";
import { type RequestHandler, type Response, Router } from "express";
import { monthEnd, monthStart } from "../../domain/opex/calendar";
import { requirePermission } from "../../middleware/auth";
import {
  operatingCostPdf,
  operatingCostXlsx,
  PDF_MIME,
  profitabilityPdf,
  profitabilityXlsx,
  XLSX_MIME,
} from "./export";
import {
  currentMonth,
  dashboard,
  operatingCost,
  profitability,
  type ReportServiceDeps,
} from "./service";

const NO_STORE = "no-store";

/** Nombre del archivo: el mes si el periodo es un mes completo; si no, `desde_a_hasta`. */
export function profitabilityFileName(from: string, to: string, format: ExportFormat): string {
  const month = from.slice(0, 7);
  const wholeMonth = from === monthStart(month) && to === monthEnd(month);
  return `rentabilidad-${wholeMonth ? month : `${from}_a_${to}`}.${format}`;
}

function send(res: Response, format: ExportFormat, fileName: string, body: Buffer): void {
  res.setHeader("Content-Type", format === "xlsx" ? XLSX_MIME : PDF_MIME);
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", NO_STORE);
  res.send(body);
}

/**
 * Reportes del dashboard (S4): módulo `dashboard_reports`, solo ADMIN (BR-42).
 * El router solo valida con Zod y delega; el cálculo vive en `domain/reports`.
 * El reporte de pérdidas lo monta `modules/orders` en `/reports/losses`.
 */
export function createReportsRouter(deps: ReportServiceDeps & { requireAuth: RequestHandler }) {
  const router = Router();
  router.use(deps.requireAuth);
  const read = requirePermission("dashboard_reports", "read");

  router.get("/operating-cost", read, async (req, res) => {
    const { month } = reportMonthQuerySchema.parse(req.query);
    res.json(await operatingCost(deps, month));
  });

  router.get("/profitability", read, async (req, res) => {
    res.json(await profitability(deps, profitabilityQuerySchema.parse(req.query)));
  });

  router.get("/dashboard", read, async (req, res) => {
    const { month } = reportMonthQuerySchema.parse(req.query);
    res.json(await dashboard(deps, month));
  });

  router.get("/profitability/export", read, async (req, res) => {
    const { from, to, format } = profitabilityExportQuerySchema.parse(req.query);
    const report = await profitability(deps, { from, to, limit: 5 });
    const body =
      format === "xlsx" ? await profitabilityXlsx(report) : await profitabilityPdf(report);
    send(res, format, profitabilityFileName(from, to, format), body);
  });

  router.get("/operating-cost/export", read, async (req, res) => {
    const query = operatingCostExportQuerySchema.parse(req.query);
    const month = query.month ?? currentMonth(deps);
    const report = await operatingCost(deps, month);
    const body =
      query.format === "xlsx" ? await operatingCostXlsx(report) : await operatingCostPdf(report);
    send(res, query.format, `costo-operativo-${month}.${query.format}`, body);
  });

  return router;
}
