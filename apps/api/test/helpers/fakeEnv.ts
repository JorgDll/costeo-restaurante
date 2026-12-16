/**
 * Entorno ficticio de pruebas (BR-46: datos de ejemplo siempre ficticios).
 * Las pruebas no necesitan base de datos: parseEnv solo valida formato.
 */
export function fakeEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    NODE_ENV: "test",
    PORT: "3001",
    DATABASE_URL: "postgresql://costeo:costeo@localhost:5432/costeo",
    JWT_SECRET: "secreto-ficticio-de-desarrollo-0123456789abcdef",
    JWT_EXPIRES_IN: "8h",
    CORS_ORIGIN: "http://localhost:5173,http://localhost:5174",
    PUBLIC_URL: "http://localhost:3001",
    SMTP_HOST: "localhost",
    SMTP_PORT: "1025",
    SMTP_SECURE: "false",
    SMTP_USER: "",
    SMTP_PASS: "",
    SMTP_FROM: "Costeo Dev <alertas@demo.local>",
    ALERT_EMAIL_TO: "admin@demo.local",
    SEED_ADMIN_EMAIL: "admin@demo.local",
    SEED_ADMIN_PASSWORD: "AdminDemo1234",
    ...overrides,
  };
}
