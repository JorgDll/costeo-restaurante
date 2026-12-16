// Semilla de datos de demo ("Taberna El Olivar Demo", BR-46): ingredientes con
// compras, platos con receta, usuarios, personal y gastos fijos. Idempotente.
// Las contraseñas vienen del .env (SEED_*), nunca del repo.
// Ejecución: pnpm --filter api db:seed
import { getEnv } from "../src/config/env";
import { getPrisma } from "../src/lib/prisma";
import { seedDemoOnDatabase } from "../src/seed/run";

// Valida el entorno completo (falla con un mensaje claro si falta algo).
getEnv();
const prisma = getPrisma();
try {
  await seedDemoOnDatabase(getPrisma, process.env);
} finally {
  await prisma.$disconnect();
}
