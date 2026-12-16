import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  dishCreateSchema,
  dishListQuerySchema,
  dishUpdateSchema,
  isPositiveDecimalString,
  recipeReplaceSchema,
} from "./index";

const CARNE = "0d1f9d6e-5b1c-4a6e-9d3a-000000000001";
const CEBOLLA = "0d1f9d6e-5b1c-4a6e-9d3a-000000000002";

/** Los issues de un valor rechazado; vacío si el esquema lo acepta. */
function issuesOf(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues;
}

describe("UT-DISH-01: esquemas Zod de platos y recetas", () => {
  it("BR-02 y BR-16 el precio de venta es un string decimal mayor que 0", () => {
    expect(
      dishCreateSchema.parse({
        name: " Ropa vieja ",
        category: "Platos fuertes",
        salePrice: "7.50",
      }),
    ).toEqual({
      name: "Ropa vieja",
      category: "Platos fuertes",
      salePrice: "7.50",
    });
    expect(isPositiveDecimalString("0.005")).toBe(true);
    expect(isPositiveDecimalString("0.000")).toBe(false);
    expect(isPositiveDecimalString("000")).toBe(false);

    for (const salePrice of ["0", "0.00", "000.0"]) {
      expect(issuesOf(dishCreateSchema, { name: "A", category: "B", salePrice })).toMatchObject([
        { path: ["salePrice"] },
      ]);
    }
    // Nunca number (BR-02).
    expect(dishCreateSchema.safeParse({ name: "A", category: "B", salePrice: 7.5 }).success).toBe(
      false,
    );
  });

  it("BR-14 rechaza que el cliente envíe el costo o el margen: son derivados", () => {
    const base = { name: "Ropa vieja", category: "Platos fuertes", salePrice: "7.50" };
    for (const derived of ["cost", "margin", "grossProfit", "suggestedPrice", "costStatus"]) {
      expect(
        dishCreateSchema.safeParse({ ...base, [derived]: "1.00" }).success,
        `no debe aceptar ${derived}`,
      ).toBe(false);
      expect(dishUpdateSchema.safeParse({ [derived]: "1.00" }).success).toBe(false);
    }
  });

  it("PATCH acepta un subconjunto y rechaza un cuerpo vacío", () => {
    expect(dishUpdateSchema.parse({ salePrice: "8.00" })).toEqual({ salePrice: "8.00" });
    expect(dishUpdateSchema.parse({ active: false })).toEqual({ active: false });
    expect(dishUpdateSchema.safeParse({}).success).toBe(false);
    expect(issuesOf(dishUpdateSchema, { salePrice: "0" })).toMatchObject([{ path: ["salePrice"] }]);
    expect(dishUpdateSchema.safeParse({ active: "no" }).success).toBe(false);
  });

  it("BR-12 una receta válida conserva su orden y normaliza los espacios", () => {
    const lines = [
      { ingredientId: CARNE, quantity: "250", unit: "G" },
      { ingredientId: CEBOLLA, quantity: "60.5", unit: "G" },
    ];
    expect(recipeReplaceSchema.parse({ lines })).toEqual({ lines });
  });

  it("BR-12 rechaza un ingrediente repetido señalando la línea repetida", () => {
    const issues = issuesOf(recipeReplaceSchema, {
      lines: [
        { ingredientId: CARNE, quantity: "250", unit: "G" },
        { ingredientId: CEBOLLA, quantity: "60", unit: "G" },
        { ingredientId: CARNE, quantity: "10", unit: "G" },
      ],
    });
    expect(issues).toMatchObject([{ path: ["lines", 2, "ingredientId"] }]);
  });

  it("BR-12 rechaza cantidades en 0 y una receta vacía", () => {
    expect(
      issuesOf(recipeReplaceSchema, { lines: [{ ingredientId: CARNE, quantity: "0", unit: "G" }] }),
    ).toMatchObject([{ path: ["lines", 0, "quantity"] }]);
    expect(
      issuesOf(recipeReplaceSchema, {
        lines: [{ ingredientId: CARNE, quantity: "0.000", unit: "G" }],
      }),
    ).toMatchObject([{ path: ["lines", 0, "quantity"] }]);
    expect(issuesOf(recipeReplaceSchema, { lines: [] })).toMatchObject([{ path: ["lines"] }]);
    expect(recipeReplaceSchema.safeParse({}).success).toBe(false);
  });

  it("BR-03 la unidad de una línea es una unidad base (G, ML, U), no una de compra", () => {
    // KG es una unidad de compra (BR-04): la receta se expresa en la unidad base.
    expect(
      recipeReplaceSchema.safeParse({
        lines: [{ ingredientId: CARNE, quantity: "0.25", unit: "KG" }],
      }).success,
    ).toBe(false);
    expect(
      recipeReplaceSchema.safeParse({
        lines: [{ ingredientId: "no-es-uuid", quantity: "1", unit: "G" }],
      }).success,
    ).toBe(false);
    expect(
      recipeReplaceSchema.safeParse({ lines: [{ ingredientId: CARNE, quantity: 250, unit: "G" }] })
        .success,
    ).toBe(false);
    // Un campo desconocido en una línea tampoco pasa.
    expect(
      recipeReplaceSchema.safeParse({
        lines: [{ ingredientId: CARNE, quantity: "1", unit: "G", cost: "1" }],
      }).success,
    ).toBe(false);
  });

  it("GET /dishes: paginación por defecto, filtros y órdenes válidos", () => {
    expect(dishListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sort: "name:asc" });
    expect(dishListQuerySchema.parse({ page: "2", pageSize: "50", sort: "margin:desc" })).toEqual({
      page: 2,
      pageSize: 50,
      sort: "margin:desc",
    });
    // Valores repetidos en la consulta llegan como arreglos: no son un número válido.
    expect(dishListQuerySchema.safeParse({ page: ["1", "2"] }).success).toBe(false);
    expect(dishListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(dishListQuerySchema.safeParse({ pageSize: "0" }).success).toBe(false);
    expect(dishListQuerySchema.safeParse({ sort: "cost:asc" }).success).toBe(false);
  });

  it("GET /dishes: q vacío es «sin filtro», active solo admite true o false y se ignoran parámetros ajenos", () => {
    expect(dishListQuerySchema.parse({ q: "", active: "true", otro: "x" })).toEqual({
      page: 1,
      pageSize: 20,
      sort: "name:asc",
      active: "true",
    });
    expect(dishListQuerySchema.parse({ q: "  pollo " })).toMatchObject({ q: "pollo" });
    expect(dishListQuerySchema.parse({ active: "false" })).toMatchObject({ active: "false" });
    expect(dishListQuerySchema.safeParse({ active: "yes" }).success).toBe(false);
    expect(dishListQuerySchema.safeParse({ q: "x".repeat(121) }).success).toBe(false);
  });
});
