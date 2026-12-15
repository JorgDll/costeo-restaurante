import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";

/**
 * Validación de variables de entorno con Zod (AC-INF-04): si falta una
 * requerida, el arranque falla con un mensaje claro que la nombra.
 * La lista completa está en docs/ARCHITECTURE.md §4 y .env.example.
 */

/**
 * Booleano de entorno requerido: la cadena vacía (típica de compose con
 * `${X:-}`) cuenta como variable ausente (refs #1); lo demás lo decide
 * z.stringbool ("true"/"false", insensible a mayúsculas).
 */
const requiredEnvBoolean = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.stringbool(),
);

/**
 * Booleano de entorno opcional: la cadena vacía o ausente cae en el valor
 * por defecto (false), igual que las variables no definidas (refs #1).
 */
const optionalEnvBoolean = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.stringbool().default(false),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3_000),
  DATABASE_URL: z
    .string()
    .min(1)
    .startsWith("postgresql://", { error: "debe ser una URL de PostgreSQL" }),
  JWT_SECRET: z.string().min(1),
  JWT_EXPIRES_IN: z.string().min(1).default("8h"),
  CORS_ORIGIN: z.string().min(1),
  PUBLIC_URL: z.string().min(1),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65_535),
  SMTP_SECURE: requiredEnvBoolean,
  SMTP_TLS_INSECURE: optionalEnvBoolean,
  // Opcionales: vacías o ausentes = SMTP sin autenticación (refs #1).
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM: z.string().min(1),
  ALERT_EMAIL_TO: z.string().min(1),
  SEED_ADMIN_EMAIL: z.email(),
  SEED_ADMIN_PASSWORD: z.string().min(8),
});

export interface Env {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  publicUrl: string;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    tlsInsecure: boolean;
    user: string;
    pass: string;
    from: string;
    alertEmailTo: string;
  };
  seedAdminEmail: string;
  seedAdminPassword: string;
}

export interface EnvIssue {
  variable: string;
  message: string;
}

/** Error de arranque por entorno inválido: el mensaje nombra cada variable. */
export class EnvValidationError extends Error {
  constructor(
    message: string,
    readonly issues: EnvIssue[],
  ) {
    super(message);
    this.name = "EnvValidationError";
  }
}

/**
 * Parsea y valida un diccionario de entorno (puro: no toca process.env),
 * para poder probarlo sin base de datos ni archivos.
 */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues: EnvIssue[] = result.error.issues.map((issue) => ({
      variable: issue.path.map(String).join(".") || "(entorno)",
      message:
        issue.code === "invalid_type" && issue.input === undefined
          ? "falta esta variable requerida"
          : issue.message,
    }));
    throw new EnvValidationError(
      "Variables de entorno inválidas o faltantes (ver .env.example):\n" +
        issues.map((issue) => `  - ${issue.variable}: ${issue.message}`).join("\n"),
      issues,
    );
  }
  const value = result.data;
  return {
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    databaseUrl: value.DATABASE_URL,
    jwtSecret: value.JWT_SECRET,
    jwtExpiresIn: value.JWT_EXPIRES_IN,
    corsOrigins: value.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    publicUrl: value.PUBLIC_URL,
    smtp: {
      host: value.SMTP_HOST,
      port: value.SMTP_PORT,
      secure: value.SMTP_SECURE,
      tlsInsecure: value.SMTP_TLS_INSECURE,
      user: value.SMTP_USER,
      pass: value.SMTP_PASS,
      from: value.SMTP_FROM,
      alertEmailTo: value.ALERT_EMAIL_TO,
    },
    seedAdminEmail: value.SEED_ADMIN_EMAIL,
    seedAdminPassword: value.SEED_ADMIN_PASSWORD,
  };
}

/** .env del monorepo (la raíz), cargado solo en desarrollo. */
const ROOT_ENV_PATH = fileURLToPath(new URL("../../../.env", import.meta.url));

let cached: Env | undefined;

/** Entorno validado de process.env (cacheado tras la primera llamada). */
export function getEnv(): Env {
  cached ??= parseEnv(loadRootEnvFile());
  return cached;
}

function loadRootEnvFile(): Record<string, string | undefined> {
  if (existsSync(ROOT_ENV_PATH)) {
    loadDotenv({ path: ROOT_ENV_PATH, quiet: true });
  }
  return process.env;
}
