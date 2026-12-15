import { describe, expect, it } from "vitest";
import { ERROR_CODES, ROLES, roleSchema } from "./index";

describe("constantes compartidas", () => {
  it("BR-41: los roles son exactamente ADMIN, INVENTARIO y RRHH", () => {
    expect(ROLES).toEqual(["ADMIN", "INVENTARIO", "RRHH"]);
    expect(roleSchema.parse("INVENTARIO")).toBe("INVENTARIO");
    expect(roleSchema.safeParse("GERENTE").success).toBe(false);
  });

  it("los códigos de error cubren la tabla de docs/API.md", () => {
    expect(ERROR_CODES).toContain("BUSINESS_RULE");
    expect(ERROR_CODES).toContain("VALIDATION_ERROR");
  });
});
