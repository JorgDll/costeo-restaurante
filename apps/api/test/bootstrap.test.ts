import { describe, expect, it } from "vitest";
import { getDummyHash, hashPassword, verifyPassword } from "../src/modules/auth/password";
import { ensureAdmin } from "../src/modules/users/service";
import { createMemoryUserRepository } from "./helpers/memory";

describe("ensureAdmin (primer ADMIN de la demo)", () => {
  it("crea el ADMIN con hash argon2 y es idempotente", async () => {
    const users = createMemoryUserRepository();
    const datos = { email: "Admin@Demo.local", password: "ClaveDemo12345", fullName: "Admin" };
    expect(await ensureAdmin(users, datos)).toEqual({ created: true });
    expect(await ensureAdmin(users, datos)).toEqual({ created: false });
    expect(users.all()).toHaveLength(1);
    const admin = users.all()[0];
    expect(admin?.role).toBe("ADMIN");
    expect(admin?.email).toBe("admin@demo.local");
    expect(admin?.passwordHash).toMatch(/^\$argon2id\$/);
  });
});

describe("password", () => {
  it("BR-44 usa argon2id con parámetros fijos (19 MiB, 2 pasadas, 1 hilo)", async () => {
    expect(await hashPassword("secreta-123")).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await getDummyHash()).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("BR-44 verifica el hash y trata un hash corrupto como contraseña incorrecta", async () => {
    const hash = await hashPassword("secreta-123");
    expect(await verifyPassword(hash, "secreta-123")).toBe(true);
    expect(await verifyPassword(hash, "otra")).toBe(false);
    expect(await verifyPassword("no-es-un-hash", "secreta-123")).toBe(false);
  });
});
