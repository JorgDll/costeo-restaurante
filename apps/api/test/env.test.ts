import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "../src/config/env";
import { fakeEnv } from "./helpers/fakeEnv";

describe("validación de variables de entorno (AC-INF-04)", () => {
  it("un entorno completo parsea y transforma los valores", () => {
    const env = parseEnv(fakeEnv());
    expect(env.port).toBe(3001);
    expect(env.nodeEnv).toBe("test");
    expect(env.smtp.secure).toBe(false);
    expect(env.corsOrigins).toEqual(["http://localhost:5173", "http://localhost:5174"]);
    expect(env.seedAdminEmail).toBe("admin@demo.local");
  });

  it("si falta una requerida, falla nombrando la variable", () => {
    try {
      parseEnv(fakeEnv({ SMTP_HOST: undefined }));
      expect.unreachable("parseEnv debía fallar sin SMTP_HOST");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).message).toContain("SMTP_HOST");
      expect((error as EnvValidationError).message).toContain("falta esta variable requerida");
    }
  });

  it("SMTP_TLS_INSECURE es opcional y por defecto false", () => {
    expect(parseEnv(fakeEnv({ SMTP_TLS_INSECURE: undefined })).smtp.tlsInsecure).toBe(false);
    expect(parseEnv(fakeEnv({ SMTP_TLS_INSECURE: "true" })).smtp.tlsInsecure).toBe(true);
  });

  it("SMTP_SECURE=true activa el TLS implícito (AC-INF-06, refs #1)", () => {
    expect(parseEnv(fakeEnv({ SMTP_SECURE: "true" })).smtp.secure).toBe(true);
  });

  it("un booleano con cadena vacía cuenta como variable ausente (refs #1)", () => {
    expect(() => parseEnv(fakeEnv({ SMTP_SECURE: "" }))).toThrow(
      /SMTP_SECURE: falta esta variable requerida/,
    );
    expect(parseEnv(fakeEnv({ SMTP_TLS_INSECURE: "" })).smtp.tlsInsecure).toBe(false);
  });

  it("SMTP_USER y SMTP_PASS son opcionales: vacío = sin autenticación (refs #1)", () => {
    const env = parseEnv(fakeEnv({ SMTP_USER: undefined, SMTP_PASS: undefined }));
    expect(env.smtp.user).toBe("");
    expect(env.smtp.pass).toBe("");
  });

  it("una DATABASE_URL que no es de PostgreSQL falla nombrando la variable", () => {
    expect(() => parseEnv(fakeEnv({ DATABASE_URL: "mysql://usuario:clave@host/db" }))).toThrow(
      /DATABASE_URL/,
    );
  });

  it("las contraseñas de semilla demasiado cortas fallan (BR-44)", () => {
    expect(() => parseEnv(fakeEnv({ SEED_ADMIN_PASSWORD: "corta" }))).toThrow(EnvValidationError);
  });
});
