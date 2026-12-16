import { z } from "zod";
import { marginPctSchema, percentSchema } from "./decimal-string";

/**
 * Configuración global (docs/API.md `/settings`). Los porcentajes viajan como
 * string decimal (BR-02). Valores por defecto: BR-18, BR-29 y BR-34.
 */
export const settingsUpdateSchema = z
  .strictObject({
    minMarginPct: marginPctSchema,
    sellsAlcohol: z.boolean({ error: "Debe ser verdadero o falso." }),
    taxRatePct: percentSchema,
    cssPct: percentSchema,
    eduInsurancePct: percentSchema,
    occupationalRiskPct: percentSchema,
    alertEmailTo: z
      .string({ error: "Debe ser texto." })
      .trim()
      .pipe(z.email({ error: "Debe ser un correo válido." }).max(254)),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo de la configuración.",
  });

export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

/** Configuración tal como la devuelve la API. */
export interface SettingsDto {
  minMarginPct: string;
  sellsAlcohol: boolean;
  taxRatePct: string;
  cssPct: string;
  eduInsurancePct: string;
  occupationalRiskPct: string;
  alertEmailTo: string;
}
