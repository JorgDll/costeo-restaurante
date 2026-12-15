import type { ErrorCode } from "@costeo/shared";
import type { NextFunction, Request, Response } from "express";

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
  // Error inesperado: se registra, pero la respuesta no filtra trazas.
  console.error("[api] error no controlado:", err);
  res.status(500).json({ error: { code: "INTERNAL", message: "Error inesperado." } });
}
