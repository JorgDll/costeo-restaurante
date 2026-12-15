import { z } from "zod";

export const WASTE_ORIGINS = ["REFERENCIA", "PERSONALIZADA", "SIN_DEFINIR"] as const;
export type WasteOrigin = (typeof WASTE_ORIGINS)[number];

export type WasteBaseUnit = "G" | "ML" | "U";

const UNSIGNED_DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;

function isBelowOneHundred(value: string): boolean {
  const integerPart = value.split(".", 1)[0] ?? "";
  const significantIntegerPart = integerPart.replace(/^0+/, "");
  return significantIntegerPart.length <= 2;
}

/** BR-09: porcentaje decimal exacto serializado, dentro de 0 ≤ merma < 100. */
export const wastePctSchema = z
  .string()
  .regex(UNSIGNED_DECIMAL_PATTERN, "wastePct debe ser un decimal válido y no negativo")
  .refine(isBelowOneHundred, { error: "wastePct debe ser menor que 100" });

export interface WasteReference {
  readonly key: string;
  readonly name: string;
  /** null cuando una misma clave agrupa ingredientes sólidos y líquidos. */
  readonly baseUnit: WasteBaseUnit | null;
  /** Decimal exacto serializado; null significa que MERMA.md no define un porcentaje. */
  readonly wastePct: string | null;
  /** Origen documental del valor, no el origen de la merma del ingrediente. */
  readonly source: string;
}

/** Catálogo transcrito de docs/MERMA.md; cambiar ambos archivos en el mismo commit. */
export const WASTE_REFERENCES = [
  {
    key: "cebolla",
    name: "Cebolla seca entera → pelada",
    baseUnit: "G",
    wastePct: "12",
    source: "USDA FBG (0.88)",
  },
  {
    key: "cebolla-verde",
    name: "Cebollina con tallo → limpia",
    baseUnit: "G",
    wastePct: "17",
    source: "USDA FBG (0.83)",
  },
  {
    key: "pimenton",
    name: "Pimentón / ají dulce entero → sin semillas ni tallo",
    baseUnit: "G",
    wastePct: "20",
    source: "USDA FBG (0.80)",
  },
  {
    key: "tomate",
    name: "Tomate entero → sin tallo ni base",
    baseUnit: "G",
    wastePct: "10",
    source: "US Foods (90 % de rendimiento)",
  },
  {
    key: "zanahoria",
    name: "Zanahoria sin hojas → pelada y cortada",
    baseUnit: "G",
    wastePct: "30",
    source: "USDA FBG (0.70)",
  },
  {
    key: "apio",
    name: "Apio en rama → limpio",
    baseUnit: "G",
    wastePct: "17",
    source: "USDA FBG (0.83)",
  },
  {
    key: "culantro",
    name: "Culantro / cilantro en manojo → hojas limpias",
    baseUnit: "G",
    wastePct: "16",
    source: "USDA FBG, cilantro (0.84)",
  },
  {
    key: "repollo",
    name: "Repollo verde entero → limpio",
    baseUnit: "G",
    wastePct: "13",
    source: "USDA FBG (0.87)",
  },
  {
    key: "lechuga",
    name: "Lechuga romana sin limpiar → lista para servir",
    baseUnit: "G",
    wastePct: "36",
    source: "USDA FBG (0.64)",
  },
  {
    key: "pepino",
    name: "Pepino entero sin pelar → en cubos",
    baseUnit: "G",
    wastePct: "2",
    source: "USDA FBG (0.98)",
  },
  {
    key: "zapallo",
    name: "Zapallo entero → pelado y sin semillas",
    baseUnit: "G",
    wastePct: "30",
    source: "USDA FBG, pumpkin (0.70)",
  },
  {
    key: "mazorca",
    name: "Maíz en mazorca sin hojas → granos",
    baseUnit: "G",
    wastePct: "46",
    source: "USDA FBG (0.54)",
  },
  {
    key: "brocoli",
    name: "Brócoli sin recortar → listo para cocinar",
    baseUnit: "G",
    wastePct: "19",
    source: "USDA FBG (0.81)",
  },
  {
    key: "papa",
    name: "Papa entera → pelada",
    baseUnit: "G",
    wastePct: "19",
    source: "USDA FBG (0.81)",
  },
  {
    key: "yuca",
    name: "Yuca entera → pelada",
    baseUnit: "G",
    wastePct: "24",
    source: "USDA FBG, cassava (0.76)",
  },
  {
    key: "otoe",
    name: "Otoe / malanga entero → pelado",
    baseUnit: "G",
    wastePct: "11",
    source: "USDA FBG, malanga (0.89)",
  },
  {
    key: "name",
    name: "Ñame entero → pelado",
    baseUnit: "G",
    wastePct: "20",
    source: "Estimación (similar a yuca)",
  },
  {
    key: "platano-verde",
    name: "Plátano verde → pelado",
    baseUnit: "G",
    wastePct: "38",
    source: "USDA FBG (0.62)",
  },
  {
    key: "platano-maduro",
    name: "Plátano maduro → pelado",
    baseUnit: "G",
    wastePct: "35",
    source: "USDA FBG (0.65)",
  },
  {
    key: "ajo",
    name: "Ajo en cabeza → dientes pelados",
    baseUnit: "G",
    wastePct: "13",
    source: "Estimación",
  },
  {
    key: "sandia",
    name: "Sandía entera → pulpa sin cáscara ni semillas",
    baseUnit: "G",
    wastePct: "48",
    source: "US Foods (52 %)",
  },
  {
    key: "limon",
    name: "Limón entero → jugo",
    baseUnit: "ML",
    wastePct: null,
    source:
      "No aplica: se compra en u y la receta usa u (merma 0) o se registra el jugo como ingrediente aparte",
  },
  {
    key: "pollo-presas",
    name: "Pollo entero en presas, con hueso → limpio (grasa, piel suelta, menudos)",
    baseUnit: "G",
    wastePct: "5",
    source: "Estimación",
  },
  {
    key: "muslo-deshuesado",
    name: "Muslo de pollo deshuesado sin piel → recortado",
    baseUnit: "G",
    wastePct: "12",
    source: "USDA FBG (0.88 en crudo)",
  },
  {
    key: "res-guisar",
    name: "Res para guisar o deshilachar (falda, aguja) → sin grasa ni nervios",
    baseUnit: "G",
    wastePct: "10",
    source: "Estimación (USDA solo da rendimientos ya cocidos)",
  },
  {
    key: "res-molida",
    name: "Carne molida",
    baseUnit: "G",
    wastePct: "0",
    source: "Sin limpieza en crudo",
  },
  {
    key: "pescado-eviscerado",
    name: "Pescado entero → eviscerado",
    baseUnit: "G",
    wastePct: "14",
    source:
      "Estimación (orden de magnitud de estudios de rendimiento en canal; fuente no verificada)",
  },
  {
    key: "pescado-filete",
    name: "Pescado entero → filete con piel",
    baseUnit: "G",
    wastePct: "56",
    source:
      "Estimación (orden de magnitud de estudios de rendimiento en filete; fuente no verificada)",
  },
  {
    key: "camaron",
    name: "Camarón con cáscara, sin cabeza → pelado y desvenado",
    baseUnit: "G",
    wastePct: "20",
    source: "Estimación",
  },
  {
    key: "huevo",
    name: "Huevo con cáscara → contenido",
    baseUnit: "U",
    wastePct: "0",
    source: "Se compra y usa por unidad (la cáscara no cuenta)",
  },
  {
    key: "sin-merma",
    name: "Arroz, frijoles y lentejas secos, harina, azúcar, sal, aceite, leche, condimentos envasados",
    baseUnit: null,
    wastePct: "0",
    source: "Nada se descarta en la preparación",
  },
] as const satisfies readonly WasteReference[];

export type WasteReferenceKey = (typeof WASTE_REFERENCES)[number]["key"];

export function getWasteReference(key: string): WasteReference | undefined {
  return WASTE_REFERENCES.find((reference) => reference.key === key);
}

export interface WasteSelectionInput {
  readonly wasteReferenceKey?: string;
  readonly wastePct?: string;
}

export interface WasteSelection {
  wastePct: string;
  wasteOrigin: WasteOrigin;
  wasteReferenceKey: string | null;
}

export type WasteReferenceErrorCode = "WASTE_REFERENCE_NOT_FOUND" | "WASTE_PCT_REQUIRED";

/** Error 400 traducible por la API, con la regla de negocio que lo originó. */
export class WasteReferenceError extends Error {
  readonly code: WasteReferenceErrorCode;
  readonly rule = "BR-11" as const;

  constructor(code: WasteReferenceErrorCode, message: string) {
    super(message);
    this.name = "WasteReferenceError";
    this.code = code;
  }
}

/**
 * BR-11: un valor explícito es PERSONALIZADA; si solo hay referencia se copia;
 * sin ambos queda 0 y SIN_DEFINIR. La referencia elegida se conserva como metadato.
 */
export function resolveWaste(selection: WasteSelectionInput): WasteSelection {
  const referenceKey = selection.wasteReferenceKey ?? null;
  const reference = referenceKey === null ? undefined : getWasteReference(referenceKey);
  if (referenceKey !== null && reference === undefined) {
    throw new WasteReferenceError(
      "WASTE_REFERENCE_NOT_FOUND",
      `La referencia de merma ${referenceKey} no existe`,
    );
  }

  if (selection.wastePct !== undefined) {
    return {
      wastePct: wastePctSchema.parse(selection.wastePct),
      wasteOrigin: "PERSONALIZADA",
      wasteReferenceKey: referenceKey,
    };
  }

  if (reference !== undefined) {
    // MERMA.md no da un % para limon: no se inventa 0 ni se marca como referencia numérica.
    if (reference.wastePct === null) {
      throw new WasteReferenceError(
        "WASTE_PCT_REQUIRED",
        `La referencia ${referenceKey} exige un porcentaje de merma explícito`,
      );
    }
    // BR-11b: se devuelve un valor copiado, nunca un enlace mutable al catálogo.
    return {
      wastePct: reference.wastePct,
      wasteOrigin: "REFERENCIA",
      wasteReferenceKey: referenceKey,
    };
  }

  return { wastePct: "0", wasteOrigin: "SIN_DEFINIR", wasteReferenceKey: null };
}
