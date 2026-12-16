// Script de `prepare`: activa el hook de firma de commits (.githooks/commit-msg).
//
// Se ejecuta en cada `pnpm install`. Dentro de la imagen de contenedor no hay
// repositorio de Git (el .dockerignore lo deja fuera), así que ahí solo se
// avisa y se sigue: si no, la instalación del contenedor fallaría.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));

if (!existsSync(new URL("../.git", import.meta.url))) {
  console.log("prepare: no hay repositorio Git (imagen de contenedor); se omite el hook.");
  process.exit(0);
}

try {
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: raiz, stdio: "inherit" });
} catch (error) {
  console.warn("prepare: no se pudo activar el hook de commits (sigue la instalación).");
  console.warn(error instanceof Error ? error.message : String(error));
}
