import type { Role } from "@costeo/shared";
import { roleSchema } from "@costeo/shared";
import { jwtVerify, SignJWT } from "jose";

/** JWT HS256 firmado con JWT_SECRET; vence según JWT_EXPIRES_IN (docs/ARCHITECTURE.md §4). */
const ALGORITHM = "HS256";

export interface TokenClaims {
  userId: string;
  role: Role;
}

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export function signToken(claims: TokenClaims, secret: string, expiresIn: string): Promise<string> {
  return new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key(secret));
}

/** Devuelve las claims o `null` si el token es inválido, está manipulado o venció. */
export async function verifyToken(token: string, secret: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: [ALGORITHM],
      requiredClaims: ["exp", "sub"],
    });
    const role = roleSchema.safeParse(payload.role);
    if (typeof payload.sub !== "string" || !role.success) return null;
    return { userId: payload.sub, role: role.data };
  } catch {
    return null;
  }
}
