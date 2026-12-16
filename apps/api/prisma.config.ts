import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7 no carga .env por sí solo: cargamos el del monorepo si existe.
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnvPath)) {
  loadDotenv({ path: rootEnvPath, quiet: true });
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // `?? ""` permite `prisma generate` sin DATABASE_URL (p. ej. en CI); los
  // comandos que conectan fallan con un error claro si falta (AC-INF-04).
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
