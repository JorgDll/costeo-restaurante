// Prueba de humo del artefacto compilado (docs/TESTS.md, refs #1): arranca
// dist/server.js con el entorno ficticio de .env.example (BR-46) en el puerto
// 3001 y comprueba que /api/v1/health responda {"status":"ok"}. Falla si el
// bundle dejó @costeo/shared como import externo: Node no puede cargar el
// TypeScript que exporta el paquete desde node_modules.
//
// Con NODE_ENV=production comprueba además que la API sirve el build de la
// web (una sola imagen, ADR 3): la raíz devuelve el index.html y una ruta de
// la API inexistente devuelve 404 en JSON, no el index.html.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseDotenv } from "dotenv";

const PUERTO = 3001;
const apiDir = fileURLToPath(new URL("../", import.meta.url));
const ejemplo = readFileSync(
  fileURLToPath(new URL("../../../.env.example", import.meta.url)),
  "utf8",
);

// Build de la web: si existe (lo deja `pnpm build`), se prueba el serving
// de la SPA como en producción.
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
const hayWeb = existsSync(fileURLToPath(new URL("../../web/dist/index.html", import.meta.url)));
const entorno = {
  ...process.env,
  ...parseDotenv(ejemplo),
  PORT: String(PUERTO),
  ...(hayWeb
    ? {
        NODE_ENV: "production",
        WEB_DIST_PATH: webDist,
        // En producción no se puede usar el secreto de ejemplo de
        // .env.example (apps/api/src/config/env.ts lo rechaza); aquí va uno
        // ficticio distinto.
        JWT_SECRET: "secreto-ficticio-de-la-prueba-de-humo-0123456789",
      }
    : {}),
};

const server = spawn(process.execPath, ["dist/server.js"], {
  cwd: apiDir,
  env: entorno,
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

const cuerpo = await respuesta.json();
if (cuerpo.status !== "ok") {
  console.error(`smoke: /health respondió algo inesperado: ${JSON.stringify(cuerpo)}`);
  server.kill();
  process.exit(1);
}

console.log(
  `smoke: dist/server.js sirve http://127.0.0.1:${PUERTO}/api/v1/health → {"status":"ok"}`,
);

// Con el build de la web presente, se comprueba que la misma imagen sirve la
// SPA y que la API sigue respondiendo en JSON.
if (hayWeb) {
  const raiz = await fetch(`http://127.0.0.1:${PUERTO}/`);
  const html = await raiz.text();
  if (!raiz.ok || !html.includes('id="root"')) {
    console.error("smoke: la raíz no devolvió el index.html de la web.");
    server.kill();
    process.exit(1);
  }

  const rutaApi = await fetch(`http://127.0.0.1:${PUERTO}/api/v1/no-existe`);
  const cuerpoApi = await rutaApi.json();
  if (rutaApi.status !== 404 || cuerpoApi?.error?.code !== "NOT_FOUND") {
    console.error("smoke: una ruta de la API inexistente no respondió 404 en JSON.");
    server.kill();
    process.exit(1);
  }

  console.log("smoke: la misma imagen sirve la web (index.html) y la API (404 en JSON).");
}

server.kill();
