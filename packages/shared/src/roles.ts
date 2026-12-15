import { z } from "zod";

/**
 * Roles del sistema (BR-41). La autorización se valida en la API en cada
 * endpoint (BR-43); ocultar botones en la interfaz no cuenta como control.
 */
export const ROLES = ["ADMIN", "INVENTARIO", "RRHH"] as const;
export type Role = (typeof ROLES)[number];

/** Esquema Zod del rol, compartido por la API y los formularios de la web. */
export const roleSchema = z.enum(ROLES);
