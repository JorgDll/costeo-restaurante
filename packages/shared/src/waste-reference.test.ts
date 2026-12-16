import { describe, expect, it } from "vitest";
import {
  getWasteReference,
  resolveWaste,
  WASTE_REFERENCES,
  wastePctSchema,
} from "./waste-reference";

describe("UT-COST-08 catálogo compartido de merma", () => {
  it("BR-11 expone el catálogo y valida todos sus porcentajes numéricos", () => {
    expect(WASTE_REFERENCES).toHaveLength(31);
    expect(getWasteReference("cebolla")).toMatchObject({
      baseUnit: "G",
      wastePct: "12",
      source: "USDA FBG (0.88)",
    });
    expect(getWasteReference("limon")).toMatchObject({ baseUnit: "ML", wastePct: null });

    for (const reference of WASTE_REFERENCES) {
      if (reference.wastePct !== null) {
        expect(wastePctSchema.safeParse(reference.wastePct).success).toBe(true);
      }
    }
  });

  it("BR-09 acepta porcentajes de 0 a 99.99 con hasta 2 decimales", () => {
    for (const wastePct of ["0", "8.5", "99.99", "0.75"]) {
      expect(wastePctSchema.parse(wastePct)).toBe(wastePct);
    }
  });

  it.each(["-5", "100", "99.999", "10.123", "099.5", "abc", ""])(
    "BR-09 invalida el porcentaje explícito %j",
    (wastePct) => {
      expect(wastePctSchema.safeParse(wastePct).success).toBe(false);
    },
  );

  it("BR-11 da prioridad al valor explícito y permite personalizar limon", () => {
    expect(resolveWaste({ wasteReferenceKey: "limon", wastePct: "70.5" })).toEqual({
      wastePct: "70.5",
      wasteOrigin: "PERSONALIZADA",
      wasteReferenceKey: "limon",
    });
  });
});
