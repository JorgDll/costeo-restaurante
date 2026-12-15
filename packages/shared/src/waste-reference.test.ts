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

  it("BR-09 acepta porcentajes decimales entre 0 inclusive y 100 exclusive", () => {
    for (const wastePct of ["0", "8.5", "99.999", "099.5"]) {
      expect(wastePctSchema.parse(wastePct)).toBe(wastePct);
    }
  });

  it.each(["-5", "100", "abc", ""])(
    "BR-09/BR-11 invalida el porcentaje explícito %j",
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
