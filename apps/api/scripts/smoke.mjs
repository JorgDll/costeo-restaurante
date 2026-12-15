// Prueba de humo del artefacto compilado (docs/TESTS.md, refs #1): arranca
// dist/server.js con el entorno ficticio de .env.example (BR-46) en el puerto
// 3001 y comprueba que /api/v1/health responda {"status":"ok"}. Falla si el
// bundle dejó @costeo/shared como import externo: Node no puede cargar el
// TypeScript que exporta el paquete desde node_modules.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseDotenv } from "dotenv";

const PUERTO = 3001;
const apiDir = fileURLToPath(new URL("../", import.meta.url));
const ejemplo = readFileSync(
  fileURLToPath(new URL("../../../.env.example", import.meta.url)),
  "utf8",
);

const server = spawn(process.execPath, ["dist/server.js"], {
  cwd: apiDir,
  env: { ...process.env, ...parseDotenv(ejemplo), PORT: String(PUERTO) },
  stdio: ["ignore", "pipe", "pipe"],
});

let salida = "";
server.stdout.on("data", (fragmento) => (salida += fragmento));
server.stderr.on("data", (fragmento) => (salida += fragmento));

async function esperarSalud(url, limiteMs) {
  while (Date.now() < limiteMs) {
    if (server.exitCode !== null) return null; // El proceso murió antes de responder.
    try {
      const respuesta = await fetch(url);
      if (respuesta.ok) return respuesta;
    } catch {
      // Todavía no escucha: reintentar hasta el límite.
    }
    await new Promise((resolver) => setTimeout(resolver, 200));
  }
  return null;
}

const respuesta = await esperarSalud(
  `http://127.0.0.1:${PUERTO}/api/v1/health`,
  Date.now() + 15_000,
);

if (respuesta === null) {
  // Darle un instante al proceso para volcar su error antes de reportar.
  await new Promise((resolver) => setTimeout(resolver, 200));
  console.error(`smoke: dist/server.js no respondió en el puerto ${PUERTO}. Salida:\n${salida}`);
  server.kill();
  process.exit(1);
}

server.kill();

const cuerpo = await respuesta.json();
if (cuerpo.status !== "ok") {
  console.error(`smoke: /health respondió algo inesperado: ${JSON.stringify(cuerpo)}`);
  process.exit(1);
}

console.log(
  `smoke: dist/server.js sirve http://127.0.0.1:${PUERTO}/api/v1/health → {"status":"ok"}`,
);
