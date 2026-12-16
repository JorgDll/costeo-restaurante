import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env";
import { createPrismaDeps } from "../src/deps";
import { fakeEnv } from "./helpers/fakeEnv";

/** Humo de las dependencias reales: sin `alerts` la app arrancaría sin evaluar ninguna alerta (BR-22, BR-23). */
describe("createPrismaDeps", () => {
  it("BR-24 incluye el repositorio de alertas, así que la app real sí las evalúa", () => {
    const deps = createPrismaDeps(parseEnv(fakeEnv()));
    expect(deps.alerts).toBeDefined();
    expect(deps.employees).toBeDefined();
    expect(deps.fixedExpenses).toBeDefined();
  });
});
