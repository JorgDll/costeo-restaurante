import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRUST_PROXY,
  EnvValidationError,
  EXAMPLE_JWT_SECRET,
  EXAMPLE_SEED_PASSWORDS,
  parseEnv,
  parseTrustProxy,
} from "../src/config/env";
import { fakeEnv } from "./helpers/fakeEnv";

describe("JWT_SECRET y JWT_EXPIRES_IN (AC-INF-04, BR-44)", () => {
  it("rechaza un JWT_SECRET de menos de 32 caracteres nombrando la variable", () => {
    expect(() => parseEnv(fakeEnv({ JWT_SECRET: "corto" }))).toThrow(/JWT_SECRET: .*32 caracteres/);
  });

  it("en producción rechaza el secreto de ejemplo de .env.example; en desarrollo lo acepta", () => {
    expect(() =>
      parseEnv(fakeEnv({ NODE_ENV: "production", JWT_SECRET: EXAMPLE_JWT_SECRET })),
    ).toThrow(/JWT_SECRET: .*ejemplo/);
    expect(
      parseEnv(fakeEnv({ NODE_ENV: "development", JWT_SECRET: EXAMPLE_JWT_SECRET })).jwtSecret,
    ).toBe(EXAMPLE_JWT_SECRET);
  });

  it("en producción el secreto de ejemplo se rechaza siempre: no hay opt-in (BR-44, refs #4)", () => {
    // No existe ninguna bandera que habilite el secreto de ejemplo: el
    // compose exige un JWT_SECRET propio (`:?`).
    expect(() =>
      parseEnv(fakeEnv({ NODE_ENV: "production", JWT_SECRET: EXAMPLE_JWT_SECRET })),
    ).toThrow(/JWT_SECRET: .*ejemplo/);
    // La variable de entorno sobrante no abre ninguna puerta.
    expect(() =>
      parseEnv(
        fakeEnv({
          NODE_ENV: "production",
          JWT_SECRET: EXAMPLE_JWT_SECRET,
          ALLOW_EXAMPLE_JWT_SECRET: "true",
        }),
      ),
    ).toThrow(/JWT_SECRET: .*ejemplo/);
  });

  it.each(["8h", "30m", "45s", "7d"])("acepta JWT_EXPIRES_IN %s", (valor) => {
    expect(parseEnv(fakeEnv({ JWT_EXPIRES_IN: valor })).jwtExpiresIn).toBe(valor);
  });

  it.each(["8", "ocho horas", "8H", "-1h", "1.5h"])(
    "rechaza JWT_EXPIRES_IN %s nombrando la variable",
    (valor) => {
      expect(() => parseEnv(fakeEnv({ JWT_EXPIRES_IN: valor }))).toThrow(/JWT_EXPIRES_IN/);
    },
  );
});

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

  it("las contraseñas de semilla pueden ir vacías: el bootstrap genera una (BR-44)", () => {
    const env = parseEnv(fakeEnv({ SEED_ADMIN_PASSWORD: "" }));
    expect(env.seedAdminPassword).toBe("");
  });

  it("BR-44 en producción rechaza las contraseñas de ejemplo de la semilla", () => {
    const production = { NODE_ENV: "production", JWT_SECRET: "x".repeat(40) };
    for (const name of ["SEED_ADMIN_PASSWORD", "SEED_INVENTARIO_PASSWORD", "SEED_RRHH_PASSWORD"]) {
      for (const password of EXAMPLE_SEED_PASSWORDS) {
        expect(() => parseEnv(fakeEnv({ ...production, [name]: password }))).toThrow(name);
      }
    }
    // Una contraseña propia, o vacía, sí pasa; y fuera de producción también.
    expect(() =>
      parseEnv(fakeEnv({ ...production, SEED_ADMIN_PASSWORD: "Propia-8472-x" })),
    ).not.toThrow();
    expect(() => parseEnv(fakeEnv({ ...production, SEED_ADMIN_PASSWORD: "" }))).not.toThrow();
    expect(() => parseEnv(fakeEnv({ SEED_ADMIN_PASSWORD: "AdminDemo1234" }))).not.toThrow();
  });
});

describe("TRUST_PROXY (proxy de reenvío, docs/ARCHITECTURE.md §6)", () => {
  it("es opcional: si no está, la app no confía en ningún proxy", () => {
    expect(parseEnv(fakeEnv()).trustProxy).toBe(DEFAULT_TRUST_PROXY);
    expect(parseEnv(fakeEnv()).trustProxy).toBe(false);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: undefined })).trustProxy).toBe(false);
  });

  it("la cadena vacía cuenta como variable ausente (compose con una variable vacía)", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "" })).trustProxy).toBe(false);
  });

  it("acepta 'true' y 'false' sin distinguir mayúsculas", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "true" })).trustProxy).toBe(true);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "TRUE" })).trustProxy).toBe(true);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "false" })).trustProxy).toBe(false);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "False" })).trustProxy).toBe(false);
  });

  it("acepta un número de saltos", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "1" })).trustProxy).toBe(1);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "2" })).trustProxy).toBe(2);
  });

  it("acepta '0' explícitamente como false (ningún proxy de confianza, refs #4)", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "0" })).trustProxy).toBe(false);
    expect(parseTrustProxy("0")).toBe(false);
  });

  it("acepta una IPv6 y un CIDR IPv6 (refs #4)", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "::1" })).trustProxy).toBe("::1");
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "2001:db8::/32" })).trustProxy).toBe("2001:db8::/32");
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "fe80::1" })).trustProxy).toBe("fe80::1");
  });

  it("rechaza IPv6 mal formadas y prefijos imposibles (refs #4)", () => {
    for (const valor of [
      "2001:db8:::1",
      "gggg::1",
      "2001:db8::/200",
      "10.0.0.0/33",
      "::1/129",
      "1.2.3",
      "1.2.3.4.5",
    ]) {
      expect(() => parseEnv(fakeEnv({ TRUST_PROXY: valor }))).toThrow(/TRUST_PROXY/);
    }
  });

  it("acepta una IP suelta, un CIDR y una lista separada por comas", () => {
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "192.168.87.30" })).trustProxy).toBe("192.168.87.30");
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "10.0.0.0/8" })).trustProxy).toBe("10.0.0.0/8");
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "loopback, 10.0.0.0/8" })).trustProxy).toEqual([
      "loopback",
      "10.0.0.0/8",
    ]);
    expect(parseEnv(fakeEnv({ TRUST_PROXY: "loopback,linklocal" })).trustProxy).toEqual([
      "loopback",
      "linklocal",
    ]);
  });

  it("rechaza un valor que no es 'true', 'false', un número ni una lista de IP/CIDR", () => {
    for (const valor of ["quizás", "1.5", "-1", "10.0.0.0/8/8", "999.1.1.1"]) {
      expect(() => parseEnv(fakeEnv({ TRUST_PROXY: valor }))).toThrow(/TRUST_PROXY/);
    }
  });

  it("parseTrustProxy es puro y acepta valores ya normalizados", () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy(" 1 ")).toBe(1);
    expect(parseTrustProxy("0")).toBe(false);
    expect(parseTrustProxy("loopback, 10.0.0.0/8")).toEqual(["loopback", "10.0.0.0/8"]);
    expect(() => parseTrustProxy("no-es-una-ip")).toThrow(EnvValidationError);
  });
});

describe("WEB_DIST_PATH (build de la SPA que sirve Express)", () => {
  it("tiene un valor por defecto y se puede sobrescribir", () => {
    expect(parseEnv(fakeEnv()).webDistPath).toBe("/app/apps/web/dist");
    expect(parseEnv(fakeEnv({ WEB_DIST_PATH: "/srv/web" })).webDistPath).toBe("/srv/web");
  });
});
