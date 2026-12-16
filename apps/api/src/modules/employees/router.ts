import {
  employeeCreateSchema,
  employeeListQuerySchema,
  employeeUpdateSchema,
  payrollQuerySchema,
  workLogCreateSchema,
  workLogListQuerySchema,
} from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { requirePermission } from "../../middleware/auth";
import type { EmployeeServiceDeps, PayrollServiceDeps } from "./service";
import {
  createEmployee,
  createWorkLog,
  deleteWorkLog,
  getEmployee,
  getPayroll,
  listEmployees,
  listWorkLogs,
  updateEmployee,
} from "./service";

const idParamSchema = z.object({ id: z.uuid({ error: "Debe ser un UUID válido." }) });

/**
 * Empleados y sus jornadas: módulo `hr` (ADMIN y RRHH escriben; INVENTARIO no
 * entra, BR-42). El router solo valida con Zod y delega en el servicio; el
 * cálculo vive en `domain/opex`.
 */
export function createEmployeesRouter(
  deps: EmployeeServiceDeps & { requireAuth: RequestHandler },
): Router {
  const router = Router();
  router.use(deps.requireAuth);
  const service: EmployeeServiceDeps = { employees: deps.employees, clock: deps.clock };

  router.get("/", requirePermission("hr", "read"), async (req, res) => {
    res.json(await listEmployees(deps.employees, employeeListQuerySchema.parse(req.query)));
  });

  router.post("/", requirePermission("hr", "write"), async (req, res) => {
    const input = employeeCreateSchema.parse(req.body);
    res.status(201).json(await createEmployee(deps.employees, input));
  });

  router.get("/:id", requirePermission("hr", "read"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    res.json(await getEmployee(deps.employees, id));
  });

  router.patch("/:id", requirePermission("hr", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = employeeUpdateSchema.parse(req.body);
    res.json(await updateEmployee(service, id, input));
  });

  router.get("/:id/work-logs", requirePermission("hr", "read"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const { month } = workLogListQuerySchema.parse(req.query);
    res.json(await listWorkLogs(deps.employees, id, month));
  });

  router.post("/:id/work-logs", requirePermission("hr", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = workLogCreateSchema.parse(req.body);
    res.status(201).json(await createWorkLog(service, id, input));
  });

  return router;
}

/** `DELETE /work-logs/:id`: corregir una jornada equivocada. */
export function createWorkLogsRouter(deps: {
  employees: EmployeeServiceDeps["employees"];
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.delete("/:id", requirePermission("hr", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    await deleteWorkLog(deps.employees, id);
    res.status(204).end();
  });

  return router;
}

/** `GET /payroll?month=`: costo de personal del mes (BR-28, BR-29). */
export function createPayrollRouter(
  deps: PayrollServiceDeps & { requireAuth: RequestHandler },
): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("hr", "read"), async (req, res) => {
    const { month } = payrollQuerySchema.parse(req.query);
    res.json(await getPayroll(deps, month));
  });

  return router;
}
