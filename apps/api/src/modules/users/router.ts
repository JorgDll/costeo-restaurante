import { userCreateSchema, userUpdateSchema } from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { requirePermission } from "../../middleware/auth";
import { ApiError } from "../../middleware/errors";
import type { UserRepository } from "./repository";
import { createUser, listUsers, updateUser } from "./service";

const idParamSchema = z.object({ id: z.uuid({ error: "Debe ser un UUID válido." }) });
const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Usuarios: solo ADMIN (fila "Usuarios y configuración" de BR-42). */
export function createUsersRouter(deps: {
  users: UserRepository;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", requirePermission("users_settings", "read"), async (req, res) => {
    const { page, pageSize } = pageQuerySchema.parse(req.query);
    res.json(await listUsers(deps.users, page, pageSize));
  });

  router.post("/", requirePermission("users_settings", "write"), async (req, res) => {
    const input = userCreateSchema.parse(req.body);
    res.status(201).json(await createUser(deps.users, input));
  });

  router.patch("/:id", requirePermission("users_settings", "write"), async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = userUpdateSchema.parse(req.body);
    if (!req.auth) throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión para continuar.");
    res.json(await updateUser(deps.users, req.auth.id, id, input));
  });

  return router;
}
