import { PrismaPg } from "@prisma/adapter-pg";
// Cliente generado en apps/api/generated/prisma con: pnpm --filter api prisma generate
import { PrismaClient } from "../../generated/prisma/client";
import { getEnv } from "../config/env";

let instance: PrismaClient | undefined;

/**
 * Cliente Prisma compartido (singleton) sobre el adaptador de PostgreSQL.
 * El esquema llega con la tarea `esquema-bd`; hasta entonces el cliente
 * existe pero no tiene modelos.
 */
export function getPrisma(): PrismaClient {
  instance ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: getEnv().databaseUrl }),
  });
  return instance;
}
