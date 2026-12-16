import { describe, expect, it } from "vitest";
import { inventoryListQuerySchema, movementCreateSchema } from "./index";

const ID = "0d1f9d6e-5b1c-4a6e-9d3a-000000000001";

function issuePaths(value: unknown): string[] {
  const result = movementCreateSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("UT-INV-02: esquemas Zod del inventario", () => {
  it("BR-20 un AJUSTE exige el motivo y acepta cantidad con signo", () => {
    expect(
      movementCreateSchema.parse({
        ingredientId: ID,
        type: "AJUSTE",
        quantity: "-350",
        reason: " Conteo ",
      }),
    ).toEqual({ ingredientId: ID, type: "AJUSTE", quantity: "-350", reason: "Conteo" });
    expect(issuePaths({ ingredientId: ID, type: "AJUSTE", quantity: "5" })).toEqual(["reason"]);
    expect(issuePaths({ ingredientId: ID, type: "AJUSTE", quantity: "5", reason: "  " })).toEqual([
      "reason",
    ]);
  });

  it("BR-20 la merma se indica en positivo y no admite cero; los tipos automáticos se rechazan", () => {
    expect(
      movementCreateSchema.safeParse({ ingredientId: ID, type: "SALIDA_MERMA", quantity: "2.5" })
        .success,
    ).toBe(true);
    expect(issuePaths({ ingredientId: ID, type: "SALIDA_MERMA", quantity: "-2" })).toEqual([
      "quantity",
    ]);
    expect(issuePaths({ ingredientId: ID, type: "SALIDA_MERMA", quantity: "0.000" })).toEqual([
      "quantity",
    ]);
    expect(issuePaths({ ingredientId: ID, type: "ENTRADA", quantity: "1" })).toEqual(["type"]);
    expect(issuePaths({ ingredientId: ID, type: "SALIDA_PREPARACION", quantity: "1" })).toEqual([
      "type",
    ]);
  });

  it("BR-02 la cantidad viaja como texto decimal con hasta 3 decimales", () => {
    expect(issuePaths({ ingredientId: ID, type: "SALIDA_MERMA", quantity: 5 })).toEqual([
      "quantity",
    ]);
    expect(issuePaths({ ingredientId: ID, type: "SALIDA_MERMA", quantity: "1.2345" })).toEqual([
      "quantity",
    ]);
  });

  it("los filtros del listado tienen valores por defecto", () => {
    expect(inventoryListQuerySchema.parse({})).toEqual({
      includeInactive: false,
      page: 1,
      pageSize: 20,
    });
    expect(
      inventoryListQuerySchema.parse({ status: "BAJO", includeInactive: "true" }),
    ).toMatchObject({
      status: "BAJO",
      includeInactive: true,
    });
  });
});
