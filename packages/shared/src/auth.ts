import { z } from "zod";
import { roleSchema } from "./roles";

/** Esquemas de autenticación y usuarios (docs/API.md, "Autenticación y usuarios"). */

const emailSchema = z
  .string({ error: "Debe ser texto." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Debe ser un correo válido." }).max(254));

const passwordSchema = z
  .string({ error: "Debe ser texto." })
  .min(8, { error: "Debe tener al menos 8 caracteres." })
  .max(128, { error: "Debe tener como máximo 128 caracteres." });

const fullNameSchema = z
  .string({ error: "Debe ser texto." })
  .trim()
  .min(1, { error: "No puede estar vacío." })
  .max(120, { error: "Debe tener como máximo 120 caracteres." });

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z
    .string({ error: "Debe ser texto." })
    .min(1, { error: "No puede estar vacía." })
    .max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const userCreateSchema = z.strictObject({
  email: emailSchema,
  fullName: fullNameSchema,
  role: roleSchema,
  password: passwordSchema,
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

/** Editar, cambiar el rol, desactivar o restablecer la contraseña. */
export const userUpdateSchema = z
  .strictObject({
    email: emailSchema,
    fullName: fullNameSchema,
    role: roleSchema,
    active: z.boolean({ error: "Debe ser verdadero o falso." }),
    password: passwordSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo para actualizar.",
  });
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

/** Usuario público: nunca incluye el hash de la contraseña (AC-AUTH-05). */
export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  role: z.infer<typeof roleSchema>;
  active: boolean;
  createdAt: string;
}
