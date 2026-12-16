import { existsSync } from "node:fs";
import { isIP } from "node:net";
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

/** Valor de ejemplo de .env.example: público, no sirve como secreto real en producción. */
export const EXAMPLE_JWT_SECRET = "cambia-esto-por-un-secreto-ficticio-largo-de-desarrollo";

/**
 * Contraseñas de ejemplo que circularon en el repo o en la documentación
 * (BR-44, BR-46). En producción ninguna `SEED_*_PASSWORD` puede ser una de
 * ellas; el bootstrap de la semilla usa la misma lista.
 */
export const EXAMPLE_SEED_PASSWORDS: readonly string[] = [
  "AdminDemo1234",
  "InventarioDemo1234",
  "RrhhDemo1234",
];

/** Contraseña de semilla: vacía (el bootstrap genera una al azar) o de 8+ caracteres. */
const seedPassword = z
  .string()
  .default("")
  .refine((value) => value === "" || value.length >= 8, {
    error: "debe tener al menos 8 caracteres",
  });

/**
 * `TRUST_PROXY` (opcional) le dice a Express qué proxies de reenvío son de
 * fiar, para que `req.ip` sea la IP real del cliente y no la del proxy
 * (documentación de Express, "Behind proxies"). Sin esto, el límite de
 * intentos de login (BR-44) cuenta la IP del Nginx Proxy Manager y bloquea a
 * todos los usuarios a la vez.
 *
 * Acepta (todo en minúsculas, sin espacios):
 * - `false` (valor por defecto): la app habla directo con el cliente.
 * - `true`: confía en el valor más a la izquierda de `X-Forwarded-For`.
 * - un número de saltos: `1` = el proxy más cercano.
 * - una lista de IP o CIDR separada por comas: `loopback, 10.0.0.0/8`.
 */
export type TrustProxySetting = boolean | number | string | string[];

/** Valor por defecto: sin proxy de confianza (la app ve al cliente directo). */
export const DEFAULT_TRUST_PROXY: TrustProxySetting = false;

/**
 * Ruta por defecto del build de la SPA que Express sirve en producción. En la
 * imagen de contenedor es `/app/apps/web/dist`; en local se puede apuntar con
 * `WEB_DIST_PATH`.
 */
export const DEFAULT_WEB_DIST_PATH = "/app/apps/web/dist";

const TRUST_PROXY_IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Un elemento de la lista de `TRUST_PROXY` es válido si es un nombre de
 * subred predefinido de Express (`loopback`, `linklocal`, `uniquelocal`), una
 * IPv4, un CIDR IPv4 (`10.0.0.0/8`) o una IPv6 (con su CIDR opcional).
 *
 * La validación de la dirección usa `node:net` (`isIP`): es la que usa
 * Express al aplicar la lista y no acepta IPv4 "casi válida" como
 * `999.1.1.1` ni IPv4 en forma IPv6 (`::ffff:1.2.3.4` como IPv6 sí, pero
 * como IPv4 no). El prefijo de un CIDR se compara con los bits de la
 * dirección (refs #4).
 */
function isValidTrustProxyEntry(entry: string): boolean {
  if (["loopback", "linklocal", "uniquelocal"].includes(entry)) return true;
  const parts = entry.split("/");
  if (parts.length > 2) return false;
  const address = parts[0] ?? "";
  const prefix = parts[1];
  if (prefix !== undefined && !/^\d{1,3}$/.test(prefix)) return false;
  const family = isIP(address);
  if (family === 4) {
    if (!TRUST_PROXY_IPV4.test(address)) return false;
    if (!address.split(".").every((octet) => Number(octet) <= 255)) return false;
    // El prefijo de un CIDR IPv4 no puede pasar de 32 bits.
    if (prefix !== undefined && Number(prefix) > 32) return false;
    return true;
  }
  if (family === 6) {
    // El prefijo de un CIDR IPv6 no puede pasar de 128 bits.
    if (prefix !== undefined && Number(prefix) > 128) return false;
    return true;
  }
  return false;
}

/**
 * Normaliza `TRUST_PROXY` al valor que acepta `app.set("trust proxy", …)`:
 * booleano, número de saltos o lista de IP/CIDR.
 *
 * `0` se acepta explícitamente como `false` (ningún proxy de confianza):
 * Express trata `0` como "no confíes en ningún proxy", así que es lo mismo
 * que `false` y no es un error (refs #4).
 */
export function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined) return DEFAULT_TRUST_PROXY;
  const value = raw.trim();
  if (value === "") return DEFAULT_TRUST_PROXY;
  const lower = value.toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    // 0 saltos = ningún proxy de confianza = false.
    if (hops === 0) return false;
    if (hops > 0) return hops;
    return DEFAULT_TRUST_PROXY;
  }
  const entries = value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  if (entries.length === 0) return DEFAULT_TRUST_PROXY;
  if (!entries.every(isValidTrustProxyEntry)) {
    throw new EnvValidationError(
      "Variables de entorno inválidas o faltantes (ver .env.example):\n" +
        "  - TRUST_PROXY: debe ser 'false', 'true', un número de saltos o una lista de IP/CIDR",
      [{ variable: "TRUST_PROXY", message: "valor no válido" }],
    );
  }
  // Una sola entrada se deja como cadena; varias, como lista.
  const first = entries[0];
  if (first === undefined) return DEFAULT_TRUST_PROXY;
  return entries.length === 1 ? first : entries;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3_000),
    DATABASE_URL: z
      .string()
      .min(1)
      .startsWith("postgresql://", { error: "debe ser una URL de PostgreSQL" }),
    // HS256 con un secreto corto o conocido permite falsificar tokens de ADMIN (BR-44).
    JWT_SECRET: z.string().min(32, { error: "debe tener al menos 32 caracteres" }),
    // Formato que acepta jose (setExpirationTime): número + s, m, h o d.
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/, { error: "debe ser un número seguido de s, m, h o d (p. ej. 8h)" })
      .default("8h"),
    CORS_ORIGIN: z.string().min(1),
    PUBLIC_URL: z.string().min(1),
    // Opcional: le dice a Express qué proxy de reenvío es de fiar (req.ip).
    TRUST_PROXY: z.string().optional(),
    // Ruta del build de la SPA que sirve Express en producción (contenedor).
    WEB_DIST_PATH: z.string().min(1).optional(),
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
    SEED_ADMIN_PASSWORD: seedPassword,
    SEED_INVENTARIO_PASSWORD: seedPassword,
    SEED_RRHH_PASSWORD: seedPassword,
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production") {
      for (const name of [
        "SEED_ADMIN_PASSWORD",
        "SEED_INVENTARIO_PASSWORD",
        "SEED_RRHH_PASSWORD",
      ] as const) {
        if (EXAMPLE_SEED_PASSWORDS.includes(value[name])) {
          ctx.addIssue({
            code: "custom",
            path: [name],
            message:
              "en producción no puede ser una contraseña de ejemplo; usa una propia o déjala vacía",
          });
        }
      }
    }
    if (value.NODE_ENV === "production" && value.JWT_SECRET === EXAMPLE_JWT_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "en producción no puede ser el valor de ejemplo de .env.example",
      });
    }
  });

export interface Env {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  corsOrigins: string[];
  publicUrl: string;
  /** Proxies de reenvío de fiar para `app.set("trust proxy", …)`. */
  trustProxy: TrustProxySetting;
  /** Ruta del build de la SPA que Express sirve en producción. */
  webDistPath: string;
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
    trustProxy: parseTrustProxy(value.TRUST_PROXY),
    webDistPath: value.WEB_DIST_PATH ?? DEFAULT_WEB_DIST_PATH,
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
