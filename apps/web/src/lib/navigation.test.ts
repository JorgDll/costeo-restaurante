import { describe, expect, it } from "vitest";
import { defaultRouteForRole, filterNavByRole, NAV_ITEMS } from "../lib/navigation";

/**
 * Pruebas para el filtro de navegación por rol (BR-42).
 *
 * La matriz de permisos está en @costeo/shared y no se duplica aquí.
 * Estas pruebas verifican que la navegación se filtre correctamente.
 */
describe("filterNavByRole", () => {
  it("ADMIN ve todos los módulos", () => {
    const items = filterNavByRole("ADMIN");
    // ADMIN tiene acceso a todo
    expect(items.length).toBe(NAV_ITEMS.length);
  });

  it("INVENTARIO no ve RRHH, gastos fijos, configuración ni facturación", () => {
    const items = filterNavByRole("INVENTARIO");
    const paths = items.map((i) => i.path);

    // INVENTARIO tiene acceso a: ingredientes, platos (L), cocina, alertas (L_STOCK)
    expect(paths).toContain("/ingredients");
    expect(paths).toContain("/inventory");
    expect(paths).toContain("/dishes");
    expect(paths).toContain("/kitchen");
    expect(paths).toContain("/alerts");

    // INVENTARIO NO tiene acceso a:
    expect(paths).not.toContain("/employees");
    expect(paths).not.toContain("/expenses");
    expect(paths).not.toContain("/settings");
    expect(paths).not.toContain("/orders");
    expect(paths).not.toContain("/dashboard");
  });

  it("RRHH solo ve empleados", () => {
    const items = filterNavByRole("RRHH");
    const paths = items.map((i) => i.path);

    // RRHH solo tiene acceso a empleados
    expect(paths).toContain("/employees");

    // RRHH NO tiene acceso a:
    expect(paths).not.toContain("/ingredients");
    expect(paths).not.toContain("/inventory");
    expect(paths).not.toContain("/dishes");
    expect(paths).not.toContain("/orders");
    expect(paths).not.toContain("/kitchen");
    expect(paths).not.toContain("/alerts");
    expect(paths).not.toContain("/expenses");
    expect(paths).not.toContain("/settings");
    expect(paths).not.toContain("/dashboard");
  });

  it("los ítems tienen icono y label", () => {
    for (const item of NAV_ITEMS) {
      expect(item.icon).toBeDefined();
      expect(item.label).toBeTruthy();
      expect(item.path).toMatch(/^\//);
    }
  });
});

describe("defaultRouteForRole", () => {
  it("ADMIN → /dashboard", () => {
    expect(defaultRouteForRole("ADMIN")).toBe("/dashboard");
  });

  it("INVENTARIO → /ingredients", () => {
    expect(defaultRouteForRole("INVENTARIO")).toBe("/ingredients");
  });

  it("RRHH → /employees", () => {
    expect(defaultRouteForRole("RRHH")).toBe("/employees");
  });
});
