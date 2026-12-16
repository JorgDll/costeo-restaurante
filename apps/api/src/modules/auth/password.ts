import argon2 from "argon2";

/** Hash argon2id de la contraseña (BR-44): nunca se guarda ni se registra en texto plano. */
/** Parámetros fijos de argon2id (mínimo recomendado por OWASP: 19 MiB, 2 pasadas, 1 hilo). */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

/** Verifica sin lanzar: un hash corrupto cuenta como contraseña incorrecta. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Hash de relleno para verificar aunque el correo no exista: así la respuesta
 * tarda lo mismo y no revela si el usuario existe (AC-AUTH-01). Se calcula al
 * cargar el módulo (no en la primera petición) con los mismos parámetros.
 */
const dummyHash: Promise<string> = hashPassword("contrasena-de-relleno-sin-uso");

export function getDummyHash(): Promise<string> {
  return dummyHash;
}
