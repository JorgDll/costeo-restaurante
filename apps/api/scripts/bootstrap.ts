// Arranque de datos del contenedor (docker/entrypoint.sh), después de
// `prisma migrate deploy`. Se compila con esbuild a dist/bootstrap.js: la
// imagen de producción no lleva tsx.
//   - Crea el primer ADMIN si hay SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD y no existe.
//   - Siembra la demo solo si SEED_DEMO=true (idempotente).
import { getEnv } from "../src/config/env";
import { getPrisma } from "../src/lib/prisma";
import { bootstrapDatabase } from "../src/seed/run";

getEnv();
const prisma = getPrisma();
try {
  await bootstrapDatabase(getPrisma, process.env, (message) =>
    console.log(`[bootstrap] ${message}`),
  );
} finally {
  await prisma.$disconnect();
}
