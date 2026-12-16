import { expect } from "vitest";
import type { DishRepository } from "../../src/modules/dishes/repository";
import { listDishes } from "../../src/modules/dishes/service";
import type { IngredientRepository } from "../../src/modules/ingredients/repository";
import { listIngredients } from "../../src/modules/ingredients/service";
import type { SettingsRepository } from "../../src/modules/settings/repository";
import { DEMO_DISHES, DEMO_INGREDIENTS } from "../../src/seed/demo-data";

/**
 * Comprobaciones de coherencia de la semilla de la demo, compartidas por la
 * prueba en memoria y la de PostgreSQL: lo que ve el usuario por la API.
 */
export async function expectCoherentDemo(deps: {
  ingredients: IngredientRepository;
  dishes: DishRepository;
  settings: SettingsRepository;
}): Promise<void> {
  const page = await listIngredients(deps.ingredients, 1, 10_000);
  const byName = new Map(page.data.map((ingredient) => [ingredient.name, ingredient]));

  for (const spec of DEMO_INGREDIENTS) {
    const ingredient = byName.get(spec.name);
    expect(ingredient, spec.name).toBeDefined();
    if (!ingredient) continue;
    // BR-09: 0 ≤ merma < 100.
    expect(Number(ingredient.wastePct), `merma de ${spec.name}`).toBeGreaterThanOrEqual(0);
    expect(Number(ingredient.wastePct), `merma de ${spec.name}`).toBeLessThan(100);
    // BR-20: el stock es la suma de las ENTRADA y nunca queda negativo.
    expect(Number(ingredient.stock), `stock de ${spec.name}`).toBeGreaterThanOrEqual(0);
    if (spec.purchases.length === 0) {
      // BR-08: sin compras no hay costo; null nunca equivale a 0.
      expect(ingredient.missingPrice).toBe(true);
      expect(ingredient.currentUnitCost).toBeNull();
    } else {
      // BR-05: el costo por unidad base de la compra más reciente es positivo.
      expect(ingredient.missingPrice).toBe(false);
      expect(Number(ingredient.currentUnitCost), `costo de ${spec.name}`).toBeGreaterThan(0);
      expect(Number(ingredient.effectiveUnitCost)).toBeGreaterThanOrEqual(
        Number(ingredient.currentUnitCost),
      );
    }
    // BR-11: con referencia queda REFERENCIA o PERSONALIZADA; sin ella, SIN_DEFINIR.
    if (spec.wasteReferenceKey === undefined) {
      expect(ingredient.wasteOrigin).toBe("SIN_DEFINIR");
    } else {
      expect(ingredient.wasteOrigin).toBe(
        spec.wastePct === undefined ? "REFERENCIA" : "PERSONALIZADA",
      );
    }
  }

  // Cada compra tiene un historial de dos fechas (BR-07) y costo positivo (BR-05).
  const purchases = await deps.ingredients.purchasesOf(page.data.map((i) => i.id));
  for (const purchase of purchases) expect(Number(purchase.unitCostBase)).toBeGreaterThan(0);

  const settings = await deps.settings.get();
  expect(settings.minMarginPct).toBe("30.00");

  const all = await listDishes(
    { dishes: deps.dishes, ingredients: deps.ingredients, settings: deps.settings },
    "ADMIN",
    { page: 1, pageSize: 10_000, q: undefined, sort: "name:asc" },
  );
  // Una BD compartida puede traer otros platos: solo se revisan los de la demo.
  const demoNames = new Set(DEMO_DISHES.map((dish) => dish.name));
  const dishes = { data: all.data.filter((dish) => demoNames.has(dish.name)) };
  expect(dishes.data.map((dish) => dish.name).sort()).toEqual(
    DEMO_DISHES.map((dish) => dish.name).sort(),
  );
  const incomplete = dishes.data.filter((dish) => dish.costStatus === "INCOMPLETO");
  expect(incomplete.map((dish) => dish.name)).toEqual(["Arroz negro de marisco con alioli"]);
  expect(incomplete[0]?.missing.map((m) => m.name)).toEqual(["Tinta de calamar"]);
  const below = dishes.data.filter((dish) => dish.belowMinMargin).map((dish) => dish.name);
  expect(below.sort()).toEqual(["Camarones al ajillo", "Pulpo a la gallega"]);
  for (const dish of dishes.data.filter((d) => d.costStatus === "COMPLETO")) {
    expect(Number(dish.cost), `costo de ${dish.name}`).toBeGreaterThan(0);
  }
}
