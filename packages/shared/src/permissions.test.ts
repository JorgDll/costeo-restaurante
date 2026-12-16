import { describe, expect, it } from "vitest";
import {
  accessOf,
  canSeeSalePricing,
  hasPermission,
  PERMISSION_MATRIX,
  PERMISSION_MODULES,
  ROLES,
  redactSalePricing,
} from "./index";

describe("BR-42: matriz de permisos", () => {
  it("BR-42 cubre las 12 filas de la matriz y los 3 roles de BR-41", () => {
    expect(PERMISSION_MODULES).toHaveLength(12);
    for (const modulo of PERMISSION_MODULES) {
      expect(Object.keys(PERMISSION_MATRIX[modulo]).sort()).toEqual([...ROLES].sort());
    }
  });

  it.each([
    ["users_settings", "INVENTARIO", false, false],
    ["users_settings", "RRHH", false, false],
    ["ingredients_inventory", "INVENTARIO", true, true],
    ["ingredients_inventory", "RRHH", false, false],
    ["dish_cost", "INVENTARIO", true, false],
    ["dish_cost", "RRHH", false, false],
    ["sale_pricing", "INVENTARIO", false, false],
    ["sale_pricing", "RRHH", false, false],
    ["hr", "RRHH", true, true],
    ["hr", "INVENTARIO", false, false],
    ["fixed_expenses", "RRHH", false, false],
    ["orders", "INVENTARIO", false, false],
    ["kitchen", "INVENTARIO", true, true],
    ["invoicing", "INVENTARIO", false, false],
    ["dashboard_reports", "RRHH", false, false],
    ["alerts", "ADMIN", true, false],
    ["alerts", "INVENTARIO", true, false],
    ["alerts", "RRHH", false, false],
  ] as const)("BR-42 %s / %s: leer=%s, escribir=%s", (modulo, rol, leer, escribir) => {
    expect(hasPermission(rol, modulo, "read")).toBe(leer);
    expect(hasPermission(rol, modulo, "write")).toBe(escribir);
  });

  it("BR-42: ADMIN puede escribir en todo salvo alertas (solo lectura)", () => {
    for (const modulo of PERMISSION_MODULES) {
      expect(hasPermission("ADMIN", modulo, "read")).toBe(true);
      expect(hasPermission("ADMIN", modulo, "write")).toBe(modulo !== "alerts");
    }
  });

  it("BR-42: INVENTARIO ve solo el stock de las alertas", () => {
    expect(accessOf("INVENTARIO", "alerts")).toBe("L_STOCK");
  });
});

describe("AC-AUTH-04: ocultar precio y margen a INVENTARIO", () => {
  const plato = {
    id: "p1",
    name: "Arroz con pollo",
    cost: "2.500000",
    salePrice: "9.00",
    margin: "72.22",
    grossProfit: "6.50",
  };

  it("INVENTARIO no recibe salePrice, margin ni grossProfit pero sí el costo", () => {
    const visto = redactSalePricing("INVENTARIO", plato);
    expect(visto).not.toHaveProperty("salePrice");
    expect(visto).not.toHaveProperty("margin");
    expect(visto).not.toHaveProperty("grossProfit");
    expect(visto).toMatchObject({ id: "p1", name: "Arroz con pollo", cost: "2.500000" });
  });

  it("ADMIN recibe el plato completo y el original no se muta", () => {
    expect(canSeeSalePricing("ADMIN")).toBe(true);
    expect(redactSalePricing("ADMIN", plato)).toEqual(plato);
    redactSalePricing("INVENTARIO", plato);
    expect(plato).toHaveProperty("salePrice");
  });

  it("el precio sugerido y las banderas de margen se ocultan con el precio: también delatan el margen", () => {
    const completo = { ...plato, suggestedPrice: "3.57", belowMinMargin: true, minMargin: "30.0" };

    // BR-19, BR-18 y BR-22 derivan del margen: INVENTARIO no recibe ninguno.
    for (const role of ["INVENTARIO", "RRHH"] as const) {
      const visto = redactSalePricing(role, completo);
      expect(Object.keys(visto).sort()).toEqual(["cost", "id", "name"]);
    }
    expect(redactSalePricing("ADMIN", completo)).toEqual(completo);
  });

  it("INVENTARIO lee dish_cost pero no tiene acceso a sale_pricing", () => {
    expect(hasPermission("INVENTARIO", "dish_cost", "read")).toBe(true);
    expect(hasPermission("INVENTARIO", "dish_cost", "write")).toBe(false);
    expect(hasPermission("INVENTARIO", "sale_pricing", "read")).toBe(false);
    expect(hasPermission("INVENTARIO", "sale_pricing", "write")).toBe(false);
  });

  it("RRHH tampoco ve precio ni margen y redactSalePricing los quita", () => {
    expect(canSeeSalePricing("RRHH")).toBe(false);
    const visto = redactSalePricing("RRHH", plato);
    expect(visto).not.toHaveProperty("salePrice");
    expect(visto).not.toHaveProperty("margin");
    expect(visto).not.toHaveProperty("grossProfit");
    expect(visto).toMatchObject({ id: "p1", name: "Arroz con pollo", cost: "2.500000" });
  });
});
