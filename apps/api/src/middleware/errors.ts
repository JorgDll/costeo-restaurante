import { type ErrorCode, WasteReferenceError } from "@costeo/shared";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { CostingError } from "../domain/costing/errors";

/** Mensaje genérico de solicitud inválida (docs/API.md, sección Errores). */
const INVALID_REQUEST_MESSAGE = "Hay datos inválidos en la solicitud.";

/** Error de la API con el formato de docs/API.md (sección Errores). */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Estado 4xx declarado por el propio error: lo usan los middlewares de
 * Express/body-parser (JSON mal formado → 400, payload grande → 413,
 * charset no soportado → 415).
 */
function clientErrorStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const { status, statusCode } = err as { status?: unknown; statusCode?: unknown };
  const candidate = status ?? statusCode;
  return typeof candidate === "number" &&
    Number.isInteger(candidate) &&
    candidate >= 400 &&
    candidate < 500
    ? candidate
    : undefined;
}

/** Resumen seguro para el log: sin `message` ni `meta` (BR-44). */
export function describeErrorForLog(err: unknown): { name: string; code?: string; stack?: string } {
  if (typeof err !== "object" || err === null) return { name: typeof err };
  const { name, code, stack } = err as { name?: unknown; code?: unknown; stack?: unknown };
  return {
    name: typeof name === "string" ? name : "Error",
    ...(typeof code === "string" ? { code } : {}),
    ...(typeof stack === "string"
      ? {
          stack: stack
            .split("\n")
            .filter((line) => /^\s+at /.test(line))
            .join("\n"),
        }
      : {}),
  };
}

/** Manejador central: traduce todo error al formato estándar de la API. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details.length > 0 ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Falla de validación Zod → 400 con el detalle por campo (docs/API.md).
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: INVALID_REQUEST_MESSAGE,
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  // Reglas del motor rechazadas por datos de entrada: 400 con la regla citada
  // (AC-S1-01 y AC-S1-02: BR-04 unidad incompatible y BR-05 cantidad o precio
  // en 0; BR-09/BR-11 de la merma desde `resolveWaste`).
  if (err instanceof CostingError || err instanceof WasteReferenceError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: INVALID_REQUEST_MESSAGE,
        details: [{ rule: err.rule, message: err.message }],
      },
    });
    return;
  }

  // Errores 4xx de los middlewares de Express: ese estado y mensaje genérico,
  // sin exponer el detalle interno ni registrarlo como error no controlado.
  const status = clientErrorStatus(err);
  if (status !== undefined) {
    res.status(status).json({
      error: { code: "VALIDATION_ERROR", message: INVALID_REQUEST_MESSAGE },
    });
    return;
  }

  // Error inesperado: se registra, pero la respuesta no filtra trazas.
  // Solo nombre, código y traza: el mensaje y el `meta` de Prisma pueden traer
  // datos de la consulta (p. ej. passwordHash), y BR-44 prohíbe contraseñas en logs.
  console.error("[api] error no controlado:", describeErrorForLog(err));
  res.status(500).json({ error: { code: "INTERNAL", message: "Error inesperado." } });
}
