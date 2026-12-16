import {
  getWasteReference,
  resolveWaste,
  WASTE_REFERENCES,
  WasteReferenceError,
} from "@costeo/shared";
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";

const documentedPercentages = {
  cebolla: "12",
  "cebolla-verde": "17",
  pimenton: "20",
  tomate: "10",
  zanahoria: "30",
  apio: "17",
  culantro: "16",
  repollo: "13",
  lechuga: "36",
  pepino: "2",
  zapallo: "30",
  mazorca: "46",
  brocoli: "19",
  papa: "19",
  yuca: "24",
  otoe: "11",
  name: "20",
  "platano-verde": "38",
  "platano-maduro": "35",
  ajo: "13",
  sandia: "48",
  limon: null,
  "pollo-presas": "5",
  "muslo-deshuesado": "12",
  "res-guisar": "10",
  "res-molida": "0",
  "pescado-eviscerado": "14",
  "pescado-filete": "56",
  camaron: "20",
  huevo: "0",
  "sin-merma": "0",
} as const;

describe("UT-COST-08 catálogo de merma", () => {
  it("BR-11 reproduce las claves y porcentajes de MERMA.md sin duplicados", () => {
    const catalogPercentages = Object.fromEntries(
      WASTE_REFERENCES.map((reference) => [reference.key, reference.wastePct]),
    );

    expect(catalogPercentages).toEqual(documentedPercentages);
    expect(WASTE_REFERENCES).toHaveLength(31);
    expect(new Set(WASTE_REFERENCES.map((reference) => reference.key)).size).toBe(31);

    for (const reference of WASTE_REFERENCES) {
      expect(reference.name.length).toBeGreaterThan(0);
      expect(reference.source.length).toBeGreaterThan(0);
      if (reference.wastePct !== null) {
        const percentage = new Decimal(reference.wastePct);
        expect(percentage.greaterThanOrEqualTo("0")).toBe(true);
        expect(percentage.lessThan("100")).toBe(true);
      }
    }
  });

  it("BR-11 conserva nombre, unidad sugerida y origen documental de MERMA.md", () => {
    expect(getWasteReference("cebolla")).toEqual({
      key: "cebolla",
      name: "Cebolla seca entera → pelada",
      baseUnit: "G",
      wastePct: "12",
      source: "USDA FBG (0.88)",
    });
    expect(getWasteReference("limon")).toMatchObject({
      name: "Limón entero → jugo",
      baseUnit: "ML",
      wastePct: null,
    });
    expect(getWasteReference("sin-merma")).toMatchObject({
      baseUnit: null,
      wastePct: "0",
      source: "Nada se descarta en la preparación",
    });
  });

  it("BR-11 copia una referencia con origen REFERENCIA", () => {
    expect(resolveWaste({ wasteReferenceKey: "cebolla" })).toEqual({
      wastePct: "12",
      wasteOrigin: "REFERENCIA",
      wasteReferenceKey: "cebolla",
    });
  });

  it("BR-11 marca un valor explícito como PERSONALIZADA", () => {
    expect(resolveWaste({ wasteReferenceKey: "cebolla", wastePct: "8.5" })).toEqual({
      wastePct: "8.5",
      wasteOrigin: "PERSONALIZADA",
      wasteReferenceKey: "cebolla",
    });
  });

  it("BR-11 deja 0 % y SIN_DEFINIR cuando no hay referencia ni valor", () => {
    expect(resolveWaste({})).toEqual({
      wastePct: "0",
      wasteOrigin: "SIN_DEFINIR",
      wasteReferenceKey: null,
    });
  });

  it("BR-11b una copia personalizada no altera el catálogo ni futuras copias", () => {
    const existingIngredient = resolveWaste({ wasteReferenceKey: "cebolla" });
    existingIngredient.wastePct = "9";
    existingIngredient.wasteOrigin = "PERSONALIZADA";

    expect(getWasteReference("cebolla")?.wastePct).toBe("12");
    expect(resolveWaste({ wasteReferenceKey: "cebolla" }).wastePct).toBe("12");
  });

  it.each(["-5", "100", "99.999", "10.123", "abc", ""])(
    "BR-09/BR-11 rechaza el porcentaje explícito inválido %j",
    (wastePct) => {
      expect(() => resolveWaste({ wasteReferenceKey: "cebolla", wastePct })).toThrow();
    },
  );

  it("BR-11 exige un porcentaje explícito para limon con un error tipado", () => {
    expect(() => resolveWaste({ wasteReferenceKey: "limon" })).toThrow(WasteReferenceError);
    expect(() => resolveWaste({ wasteReferenceKey: "limon" })).toThrow(
      expect.objectContaining({ code: "WASTE_PCT_REQUIRED", rule: "BR-11" }),
    );
  });

  it("BR-11 rechaza una clave inexistente con un error tipado", () => {
    expect(() => resolveWaste({ wasteReferenceKey: "inexistente" })).toThrow(WasteReferenceError);
    expect(() => resolveWaste({ wasteReferenceKey: "inexistente" })).toThrow(
      expect.objectContaining({ code: "WASTE_REFERENCE_NOT_FOUND", rule: "BR-11" }),
    );
  });

  it("BR-11 exige que la referencia coincida con la unidad base del ingrediente", () => {
    // huevo mide su merma en u: no aplica a un ingrediente en g.
    expect(() => resolveWaste({ wasteReferenceKey: "huevo", baseUnit: "G" })).toThrow(
      expect.objectContaining({ code: "WASTE_REFERENCE_UNIT_MISMATCH", rule: "BR-11" }),
    );
    // Con % explícito la clave queda como metadato: la unidad también debe coincidir.
    expect(() =>
      resolveWaste({ wasteReferenceKey: "huevo", wastePct: "5", baseUnit: "ML" }),
    ).toThrow(WasteReferenceError);
    // sin-merma no declara unidad: vale para cualquier ingrediente.
    expect(resolveWaste({ wasteReferenceKey: "sin-merma", baseUnit: "ML" })).toMatchObject({
      wastePct: "0",
      wasteOrigin: "REFERENCIA",
    });
    // Mismo campo, misma referencia: sin fricción.
    expect(resolveWaste({ wasteReferenceKey: "cebolla", baseUnit: "G" })).toMatchObject({
      wastePct: "12",
      wasteOrigin: "REFERENCIA",
    });
  });
});
