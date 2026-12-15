import { z } from "zod";

export * from "./waste-reference";

/**
 * Roles del sistema (BR-41). La autorización se valida en la API en cada
 * endpoint (BR-43); ocultar botones en la interfaz no cuenta como control.
 */
export const ROLES = ["ADMIN", "INVENTARIO", "RRHH"] as const;
export type Role = (typeof ROLES)[number];

/** Esquema Zod del rol, compartido por la API y los formularios de la web. */
export const roleSchema = z.enum(ROLES);

/** Códigos de error del contrato de docs/API.md (sección Errores). */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "BUSINESS_RULE",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
