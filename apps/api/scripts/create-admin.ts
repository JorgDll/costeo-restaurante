// Crea el primer ADMIN de la demo si no existe (idempotente).
// Usa SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD del .env (ficticios, BR-46); la
// contraseña nunca se imprime. Ejecución: pnpm --filter api db:create-admin
import { getEnv } from "../src/config/env";
import { getPrisma } from "../src/lib/prisma";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { ensureAdmin } from "../src/modules/users/service";

const env = getEnv();
const prisma = getPrisma();
try {
  const { created } = await ensureAdmin(createPrismaUserRepository(getPrisma), {
    email: env.seedAdminEmail,
    password: env.seedAdminPassword,
    fullName: "Administrador Demo",
  });
  console.log(
    created
      ? `Administrador creado: ${env.seedAdminEmail}`
      : `El administrador ${env.seedAdminEmail} ya existe; no se cambió nada.`,
  );
} finally {
  await prisma.$disconnect();
}
