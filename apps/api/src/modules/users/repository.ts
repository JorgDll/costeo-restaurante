import type { Role } from "@costeo/shared";
import type { PrismaClient } from "../../../generated/prisma/client";

/** Fila de usuario tal como la guarda la BD (incluye el hash: no sale de la API). */
export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserCreateData {
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
}

export type UserUpdateData = Partial<UserCreateData & { active: boolean }>;

/** El correo ya existe (restricción única en `users.email`). */
export class EmailTakenError extends Error {
  constructor() {
    super("El correo ya está registrado.");
    this.name = "EmailTakenError";
  }
}

/**
 * Acceso a datos de usuarios. Los servicios dependen de esta interfaz, no de
 * Prisma: las pruebas inyectan una implementación en memoria sin base de datos.
 */
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  list(page: { skip: number; take: number }): Promise<{ items: UserRecord[]; total: number }>;
  /** @throws EmailTakenError si el correo ya existe. */
  create(data: UserCreateData): Promise<UserRecord>;
  /** `null` si el usuario no existe. @throws EmailTakenError si el correo nuevo ya existe. */
  update(id: string, data: UserUpdateData): Promise<UserRecord | null>;
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

/** Implementación sobre Prisma (PostgreSQL). */
export function createPrismaUserRepository(getClient: () => PrismaClient): UserRepository {
  return {
    findByEmail: (email) => getClient().user.findUnique({ where: { email } }),
    findById: (id) => getClient().user.findUnique({ where: { id } }),
    async list({ skip, take }) {
      const client = getClient();
      const [items, total] = await Promise.all([
        client.user.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip, take }),
        client.user.count(),
      ]);
      return { items, total };
    },
    async create(data) {
      try {
        return await getClient().user.create({ data });
      } catch (error) {
        if (errorCode(error) === "P2002") throw new EmailTakenError();
        throw error;
      }
    },
    async update(id, data) {
      try {
        return await getClient().user.update({ where: { id }, data });
      } catch (error) {
        if (errorCode(error) === "P2025") return null;
        if (errorCode(error) === "P2002") throw new EmailTakenError();
        throw error;
      }
    },
  };
}
