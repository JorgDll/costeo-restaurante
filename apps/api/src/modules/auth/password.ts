import argon2 from "argon2";

/** Hash argon2id de la contraseña (BR-44): nunca se guarda ni se registra en texto plano. */
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

/** Verifica sin lanzar: un hash corrupto cuenta como contraseña incorrecta. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Hash de relleno para verificar aunque el correo no exista: así la respuesta
 * tarda lo mismo y no revela si el usuario existe (AC-AUTH-01).
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("contrasena-de-relleno-sin-uso");
  return dummyHash;
}
