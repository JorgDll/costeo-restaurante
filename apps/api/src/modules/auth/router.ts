import { loginSchema, type UserDto } from "@costeo/shared";
import { type RequestHandler, Router } from "express";
import type { Env } from "../../config/env";
import { ApiError } from "../../middleware/errors";
import type { UserRepository } from "../users/repository";
import { toUserDto } from "../users/service";
import { getDummyHash, verifyPassword } from "./password";
import { signToken } from "./token";

/** Mensaje único para correo inexistente, contraseña errónea y usuario inactivo (AC-AUTH-01). */
const INVALID_CREDENTIALS = "Correo o contraseña incorrectos.";

export function createAuthRouter(deps: {
  users: UserRepository;
  env: Env;
  requireAuth: RequestHandler;
  loginLimiter: RequestHandler;
}): Router {
  const router = Router();

  /** POST /auth/login — público. */
  router.post("/login", deps.loginLimiter, async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await deps.users.findByEmail(email);
    // Siempre se verifica un hash (el de relleno si no hay usuario) para no revelar el correo por tiempo.
    const valid = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
    if (!user || !valid || !user.active) {
      throw new ApiError(401, "UNAUTHENTICATED", INVALID_CREDENTIALS);
    }
    const token = await signToken(
      { userId: user.id, role: user.role },
      deps.env.jwtSecret,
      deps.env.jwtExpiresIn,
    );
    res.json({ token, expiresIn: deps.env.jwtExpiresIn, user: toUserDto(user) });
  });

  /** GET /auth/me — cualquier rol autenticado. */
  router.get("/me", deps.requireAuth, async (req, res) => {
    const user = await deps.users.findById(req.auth?.id ?? "");
    if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión para continuar.");
    const dto: UserDto = toUserDto(user);
    res.json(dto);
  });

  return router;
}
