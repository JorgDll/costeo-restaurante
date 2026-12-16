import { createApp } from "./app";
import { getEnv } from "./config/env";

const env = getEnv();
// En producción la API sirve también el build de la SPA (una sola imagen,
// ADR 3 en docs/ARCHITECTURE.md). En desarrollo lo sirve el dev server de Vite.
const app = createApp(env, undefined, { serveWeb: env.nodeEnv === "production" });

const server = app.listen(env.port, () => {
  console.log(`API de costeo escuchando en http://localhost:${env.port} (${env.nodeEnv})`);
});

function shutdown(signal: string): void {
  console.log(`Recibida señal ${signal}; cerrando el servidor…`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
