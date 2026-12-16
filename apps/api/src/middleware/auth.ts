import {
  hasPermission,
  type PermissionAction,
  type PermissionModule,
  type Role,
} from "@costeo/shared";
import type { Request, RequestHandler } from "express";
import { verifyToken } from "../modules/auth/token";
import type { UserRepository } from "../modules/users/repository";
import { ApiError } from "./errors";

/** Usuario autenticado de la petición (rol y estado vienen de la BD, no solo del token). */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

const UNAUTHENTICATED_MESSAGE = "Inicia sesión para continuar.";

/**
 * 401 sin token, con token inválido o vencido, o si el usuario ya no existe
 * o fue desactivado (BR-45): una baja corta el acceso de inmediato y un cambio
 * de rol aplica en la siguiente petición.
 */
export function requireAuth(users: UserRepository, jwtSecret: string): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    const [scheme, token] = header?.split(" ") ?? [];
    if (scheme?.toLowerCase() !== "bearer" || !token) {
      throw new ApiError(401, "UNAUTHENTICATED", UNAUTHENTICATED_MESSAGE);
    }
    const claims = await verifyToken(token, jwtSecret);
    if (!claims) throw new ApiError(401, "UNAUTHENTICATED", UNAUTHENTICATED_MESSAGE);

    const user = await users.findById(claims.userId);
    if (!user?.active) throw new ApiError(401, "UNAUTHENTICATED", UNAUTHENTICATED_MESSAGE);

    req.auth = { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
    next();
  };
}

const FORBIDDEN_MESSAGE = "Tu rol no tiene permiso para esta acción.";

/** 403 si el rol del usuario autenticado no está en la lista (va después de `requireAuth`). */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      throw new ApiError(403, "FORBIDDEN", FORBIDDEN_MESSAGE);
    }
    next();
  };
}

/**
 * 403 según la matriz BR-42 (`PERMISSION_MATRIX` de @costeo/shared): los
 * routers de los módulos declaran su módulo y acción, no los roles a mano.
 */
export function requirePermission(
  module: PermissionModule,
  action: PermissionAction,
): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth || !hasPermission(req.auth.role, module, action)) {
      throw new ApiError(403, "FORBIDDEN", FORBIDDEN_MESSAGE);
    }
    next();
  };
}

/**
 * Actor autenticado de la petición, para los handlers que necesitan su id.
 * En runtime `requireAuth` ya garantizó que `req.auth` existe (el router lo
 * monta con `router.use` antes que toda ruta protegida); el guard tipado solo
 * estrecha para TypeScript, que no puede saberlo entre middlewares (refs #6).
 */
export function authenticatedActor(req: Request): AuthUser {
  if (!req.auth) throw new ApiError(401, "UNAUTHENTICATED", UNAUTHENTICATED_MESSAGE);
  return req.auth;
}
