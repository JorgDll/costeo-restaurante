import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Sin pruebas todavía (llegan con las pantallas); `pnpm test` pasa sin archivos.
// Las tareas de UI agregan aquí environment y setup de @testing-library.
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
