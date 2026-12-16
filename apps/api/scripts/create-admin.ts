// Crea el primer ADMIN de la demo si no existe (idempotente).
// Usa SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD del .env; sin contraseña genera una
// aleatoria y la muestra una sola vez. Ejecución: pnpm --filter api db:create-admin
import { getEnv } from "../src/config/env";
import { getPrisma } from "../src/lib/prisma";
import { createAdminOnly } from "../src/seed/run";

getEnv();
const prisma = getPrisma();
try {
  await createAdminOnly(getPrisma, process.env);
} finally {
  await prisma.$disconnect();
}
