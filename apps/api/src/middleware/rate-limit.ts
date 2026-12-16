import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "./errors";

export interface LoginRateLimitOptions {
  /** Intentos permitidos por IP dentro de la ventana. */
  limit: number;
  windowMs: number;
}

/** 10 intentos por IP cada 15 minutos (BR-44: freno a la fuerza bruta). */
export const DEFAULT_LOGIN_RATE_LIMIT: LoginRateLimitOptions = {
  limit: 10,
  windowMs: 15 * 60 * 1000,
};

/**
 * Limitador de `POST /auth/login`. Responde 429 con el formato de errores de
 * docs/API.md. `false` lo desactiva (pruebas que no lo ejercitan).
 */
export function createLoginRateLimiter(
  options: LoginRateLimitOptions | false = DEFAULT_LOGIN_RATE_LIMIT,
): RequestHandler {
  if (options === false) return (_req, _res, next) => next();
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: () => {
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
      );
    },
  });
}
