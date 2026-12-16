import {
  type BaseUnit,
  PURCHASE_FAMILY,
  PURCHASE_UNITS,
  type PurchaseUnit,
  type WasteOrigin,
} from "@costeo/shared";

/** Origen de la merma en palabras de cocina (BR-11b: la interfaz siempre lo muestra). */
export const WASTE_ORIGIN_LABEL: Record<WasteOrigin, string> = {
  REFERENCIA: "Valor de referencia",
  PERSONALIZADA: "Ajustada por tu cocina",
  SIN_DEFINIR: "Merma sin definir",
};

/** Unidades de compra de la familia de la unidad base (BR-04): kg y g para g, L y ml para ml. */
export function purchaseUnitsFor(baseUnit: BaseUnit): PurchaseUnit[] {
  return PURCHASE_UNITS.filter((unit) => PURCHASE_FAMILY[unit] === baseUnit);
}

/** Unidad de compra habitual por defecto para una unidad base. */
export function defaultPurchaseUnitFor(baseUnit: BaseUnit): PurchaseUnit {
  return baseUnit === "G" ? "KG" : baseUnit === "ML" ? "L" : "U";
}

export const PURCHASE_UNIT_NAMES: Record<PurchaseUnit, string> = {
  KG: "kilos (kg)",
  G: "gramos (g)",
  L: "litros (L)",
  ML: "mililitros (ml)",
  U: "unidades (u)",
};
