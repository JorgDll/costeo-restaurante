import { PrismaPg } from "@prisma/adapter-pg";
// Cliente generado en apps/api/generated/prisma con: pnpm --filter api prisma generate
import { PrismaClient } from "../../generated/prisma/client";
import { getEnv } from "../config/env";

let instance: PrismaClient | undefined;

/**
 * Cliente Prisma compartido (singleton) sobre el adaptador de PostgreSQL.
 * Los modelos están en prisma/schema.prisma (docs/DATABASE.md). El cliente se
 * regenera con `prisma generate`, que ya corren dev, test, typecheck y db:seed.
 */
export function getPrisma(): PrismaClient {
  instance ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: getEnv().databaseUrl }),
  });
  return instance;
}
