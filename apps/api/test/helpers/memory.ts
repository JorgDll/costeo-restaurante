import { randomUUID } from "node:crypto";
import type { Role, SettingsDto } from "@costeo/shared";
import { type AppOptions, createApp } from "../../src/app";
import { parseEnv } from "../../src/config/env";
import type { AppDeps } from "../../src/deps";
import { hashPassword } from "../../src/modules/auth/password";
import { signToken } from "../../src/modules/auth/token";
import type { SettingsRepository } from "../../src/modules/settings/repository";
import {
  EmailTakenError,
  type UserRecord,
  type UserRepository,
} from "../../src/modules/users/repository";
import { fakeEnv } from "./fakeEnv";

/**
 * Repositorios en memoria: las pruebas de integración de la API corren sin
 * PostgreSQL inyectándolos en `createApp` (docs/TESTS.md, "Sin base de datos").
 */
export function createMemoryUserRepository(initial: UserRecord[] = []): UserRepository & {
  all(): UserRecord[];
} {
  const rows = new Map<string, UserRecord>(initial.map((user) => [user.id, user]));
  const emailTaken = (email: string, exceptId?: string) =>
    [...rows.values()].some((user) => user.email === email && user.id !== exceptId);
  return {
    all: () => [...rows.values()],
    async findByEmail(email) {
      return [...rows.values()].find((user) => user.email === email) ?? null;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async list({ skip, take }) {
      const items = [...rows.values()].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      );
      return { items: items.slice(skip, skip + take), total: items.length };
    },
    async create(data) {
      if (emailTaken(data.email)) throw new EmailTakenError();
      const now = new Date();
      const user: UserRecord = {
        id: randomUUID(),
        active: true,
        createdAt: now,
        updatedAt: now,
        ...data,
      };
      rows.set(user.id, user);
      return user;
    },
    async update(id, data) {
      const current = rows.get(id);
      if (!current) return null;
      if (data.email !== undefined && emailTaken(data.email, id)) throw new EmailTakenError();
      const updated = { ...current, ...data, updatedAt: new Date() };
      rows.set(id, updated);
      return updated;
    },
  };
}

export const DEFAULT_SETTINGS: SettingsDto = {
  minMarginPct: "30.00",
  sellsAlcohol: false,
  taxRatePct: "7.00",
  cssPct: "13.25",
  eduInsurancePct: "1.50",
  occupationalRiskPct: "2.10",
  alertEmailTo: "admin@demo.local",
};

export function createMemorySettingsRepository(): SettingsRepository {
  let current: SettingsDto = { ...DEFAULT_SETTINGS };
  return {
    async get() {
      return { ...current };
    },
    async update(data) {
      current = { ...current, ...data };
      return { ...current };
    },
  };
}

/** Contraseña ficticia de las pruebas (BR-46). */
export const TEST_PASSWORD = "ClaveDemo12345";

export interface TestUsers {
  admin: UserRecord;
  inventario: UserRecord;
  rrhh: UserRecord;
  inactivo: UserRecord;
}

export async function buildTestApp(options: AppOptions = {}) {
  const env = parseEnv(fakeEnv());
  const passwordHash = await hashPassword(TEST_PASSWORD);
  const mk = (email: string, role: Role, active = true): UserRecord => ({
    id: randomUUID(),
    email,
    passwordHash,
    fullName: `Usuario ${role}`,
    role,
    active,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const seeded: TestUsers = {
    admin: mk("admin@demo.local", "ADMIN"),
    inventario: mk("cocina@demo.local", "INVENTARIO"),
    rrhh: mk("rrhh@demo.local", "RRHH"),
    inactivo: mk("baja@demo.local", "RRHH", false),
  };
  const users = createMemoryUserRepository(Object.values(seeded));
  const settings = createMemorySettingsRepository();
  const deps: AppDeps = { users, settings };
  const app = createApp(env, deps, { loginRateLimit: false, ...options });

  /** Token válido firmado como lo hace el login (sin pasar por argon2 en cada prueba). */
  const tokenFor = (user: UserRecord) =>
    signToken({ userId: user.id, role: user.role }, env.jwtSecret, "1h");
  return { app, env, users, settings, seeded, tokenFor };
}
