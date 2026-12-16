import { describe, expect, it } from "vitest";
import { Decimal } from "../costing/decimal";
import {
  assertOrderable,
  DishNotOrderableError,
  type OrderableDish,
  planKitchenSend,
} from "./kitchen";

// Caso de referencia AC-S1-05: carne 250 g a $0.0095/g con 10 % de merma → $2.64.
const ROPA_VIEJA: OrderableDish = {
  id: "d1",
  name: "Ropa vieja",
  active: true,
  salePrice: "7.5",
  recipe: [
    { ingredientId: "carne", ingredientName: "Carne", netQuantityBase: "250", wastePct: "10" },
    { ingredientId: "cebolla", ingredientName: "Cebolla", netQuantityBase: "60", wastePct: "0" },
  ],
};
const COSTS = new Map([
  ["carne", "0.0095"],
  ["cebolla", "0.0012"],
]);

function dishes(...list: OrderableDish[]) {
  return new Map(list.map((dish) => [dish.id, dish]));
}

describe("UT-ORD-03: paso a cocina (BR-21, BR-35, BR-36)", () => {
  it("BR-35 congela el precio vigente y el costo exacto a 6 decimales", () => {
    const plan = planKitchenSend(
      [{ lineId: "l1", dishId: "d1", portions: 2 }],
      dishes(ROPA_VIEJA),
      COSTS,
    );
    // 250 × 0.0095 / 0.9 = 2.638888… ; 60 × 0.0012 = 0.072 → 2.710888… → 2.710889.
    expect(plan.frozen).toEqual([{ lineId: "l1", unitPrice: "7.50", unitCost: "2.710889" }]);
  });

  it("BR-21 sale el consumo bruto por porciones, en negativo, una entrada por ingrediente", () => {
    const plan = planKitchenSend(
      [{ lineId: "l1", dishId: "d1", portions: 2 }],
      dishes(ROPA_VIEJA),
      COSTS,
    );
    expect(plan.consumption).toHaveLength(2);
    const carne = plan.consumption.find((entry) => entry.ingredientId === "carne");
    // 250 / 0.9 × 2 = 555.555…
    expect(new Decimal(carne?.quantityBase ?? "0").toFixed(3)).toBe("-555.556");
    expect(carne).toMatchObject({ lineId: "l1", dishName: "Ropa vieja" });
    const cebolla = plan.consumption.find((entry) => entry.ingredientId === "cebolla");
    expect(cebolla?.quantityBase).toBe("-120");
  });

  it("BR-36 rechaza un plato inactivo, uno sin precio y uno inexistente, todos a la vez", () => {
    const inactivo = { ...ROPA_VIEJA, id: "d2", name: "Sancocho", active: false };
    const incompleto: OrderableDish = {
      ...ROPA_VIEJA,
      id: "d3",
      name: "Pollo con habanero",
      recipe: [
        {
          ingredientId: "habanero",
          ingredientName: "Habanero",
          netQuantityBase: "5",
          wastePct: "0",
        },
      ],
    };
    try {
      assertOrderable(
        ["d1", "d2", "d3", "d9", "d2"],
        dishes(ROPA_VIEJA, inactivo, incompleto),
        COSTS,
      );
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DishNotOrderableError);
      const { problems, rule } = error as DishNotOrderableError;
      expect(rule).toBe("BR-36");
      expect(problems).toEqual([
        { dishId: "d2", name: "Sancocho", problem: "INACTIVO", missing: [] },
        {
          dishId: "d3",
          name: "Pollo con habanero",
          problem: "COSTO_INCOMPLETO",
          missing: ["Habanero"],
        },
        { dishId: "d9", name: null, problem: "NO_EXISTE", missing: [] },
      ]);
    }
  });

  it("BR-36 un plato activo sin receta tampoco se ordena", () => {
    const vacio = { ...ROPA_VIEJA, id: "d4", recipe: [] };
    expect(() => assertOrderable(["d4"], dishes(vacio), COSTS)).toThrow(DishNotOrderableError);
  });

  it("BR-36 se vuelve a exigir al pasar a cocina", () => {
    expect(() =>
      planKitchenSend(
        [{ lineId: "l1", dishId: "d1", portions: 1 }],
        dishes({ ...ROPA_VIEJA, active: false }),
        COSTS,
      ),
    ).toThrow(DishNotOrderableError);
  });
});
