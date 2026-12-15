import { z } from "zod";

/**
 * Porcentajes como string decimal exacto con hasta 2 decimales (BR-02): nunca
 * `number`. Coinciden con las columnas `Decimal(5,2)` de la tabla `settings`.
 * Las comprobaciones de rango son sobre el texto, sin convertir a float.
 */

const NOT_STRING = 'Envía el porcentaje como texto decimal, p. ej. "13.25".';

/** 0 <= x < 100 (BR-18: con 100 % o más el precio sugerido no tiene solución). */
export const marginPctSchema = z.string({ error: NOT_STRING }).regex(/^\d{1,2}(\.\d{1,2})?$/, {
  error: "Debe ser un decimal con hasta 2 decimales, mayor o igual que 0 y menor que 100.",
});

/** 0 <= x <= 100: impuesto y cargas patronales (BR-29, BR-34). */
export const percentSchema = z
  .string({ error: NOT_STRING })
  .regex(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, {
    error: "Debe ser un decimal con hasta 2 decimales entre 0 y 100.",
  });
