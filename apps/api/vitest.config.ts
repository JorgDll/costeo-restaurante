import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Pruebas unitarias del dominio en src/**, integración en test/** (docs/TESTS.md).
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // El dominio es el código de alto riesgo: cobertura >= 90 % de líneas (DoD 4).
      include: ["src/domain/**/*.ts"],
      thresholds: {
        "src/domain/**/*.ts": { lines: 90 },
      },
    },
  },
});
