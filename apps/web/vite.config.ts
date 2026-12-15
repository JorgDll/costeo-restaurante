import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// El .env vive en la raíz del monorepo; Vite lo lee desde ahí (envDir).
const monorepoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, monorepoRoot, "");
  return {
    envDir: monorepoRoot,
    plugins: [react()],
    server: {
      // `||` para que una variable vacía (compose con `${X:-}`) no dé
      // Number("") === 0 → puerto aleatorio; cae en el valor por defecto.
      port: Number(env.WEB_PORT) || 5173,
      // Proxy /api → API (docs/API.md). En un worktree se puede apuntar a otro
      // puerto con API_PROXY_TARGET en el .env de la raíz.
      proxy: {
        "/api": {
          target: env.API_PROXY_TARGET || "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
  };
});
