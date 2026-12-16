import { PURCHASE_FAMILY, type PurchaseUnit } from "@costeo/shared";
import { Decimal as BaseDecimal } from "decimal.js";

/**
 * Aritmética decimal exacta para las **vistas previas** del cliente (BR-02):
 * el costo por unidad de una compra antes de guardarla y el costo de una
 * receta mientras se arma. Redondeo half-up, como la API.
 *
 * El valor oficial siempre es el que devuelve la API al guardar: estas cifras
 * se muestran como "estimadas" y nunca se envían al servidor.
 */
export const Decimal = BaseDecimal.clone({ precision: 40, rounding: BaseDecimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof Decimal>;

const DECIMAL_INPUT = /^\d+(\.\d+)?$/;

/** Normaliza lo que escribe la persona: quita espacios y acepta coma como separador decimal. */
export function normalizeDecimalInput(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.includes(".") ? trimmed : trimmed.replace(",", ".");
}

/** ¿Es un decimal sin signo bien formado y mayor que 0? */
export function isPositiveDecimal(raw: string): boolean {
  const value = normalizeDecimalInput(raw);
  return DECIMAL_INPUT.test(value) && new Decimal(value).gt(0);
}

/** ¿Tiene como máximo `places` decimales? */
export function hasAtMostDecimals(raw: string, places: number): boolean {
  const value = normalizeDecimalInput(raw);
  const [, fraction = ""] = value.split(".");
  return fraction.length <= places;
}

function toDec(raw: string): Dec | null {
  const value = normalizeDecimalInput(raw);
  return DECIMAL_INPUT.test(value) ? new Decimal(value) : null;
}

const PURCHASE_FACTOR: Record<PurchaseUnit, number> = { KG: 1000, G: 1, L: 1000, ML: 1, U: 1 };

/**
 * BR-05: costo por unidad base = precio pagado ÷ (cantidad × factor),
 * con 4 decimales para mostrar. `null` si los datos aún no están completos.
 */
export function previewPurchaseUnitCost(
  totalPrice: string,
  quantity: string,
  unit: PurchaseUnit,
): string | null {
  const total = toDec(totalPrice);
  const qty = toDec(quantity);
  if (total === null || qty === null || total.lte(0) || qty.lte(0)) return null;
  return total.div(qty.mul(PURCHASE_FACTOR[unit])).toFixed(4);
}

/** Unidad base a la que convierte una unidad de compra (BR-04). */
export function baseUnitOf(unit: PurchaseUnit) {
  return PURCHASE_FAMILY[unit];
}

export interface RecipePreviewLine {
  /** Cantidad neta escrita por la persona (unidad base). */
  quantity: string;
  /** Costo efectivo por unidad base que dio la API (BR-10); null si no tiene precio (BR-08). */
  effectiveUnitCost: string | null;
  /**
   * Costo de la línea ya calculado por la API (con la precisión completa del
   * costo guardado) cuando la línea no cambió: así la vista previa coincide
   * con el valor oficial y solo se estiman las líneas nuevas o editadas.
   */
  savedLineCost?: string | null;
}

export interface RecipePreview {
  /** Costo estimado de cada línea con 2 decimales; null si falta la cantidad o el precio. */
  lineCosts: (string | null)[];
  /** Suma estimada con 2 decimales; null si alguna línea no tiene precio (BR-08) o no hay líneas. */
  cost: string | null;
  /** Ingredientes sin precio: el costo queda incompleto (BR-08). */
  incomplete: boolean;
}

/**
 * BR-13 en el cliente, solo para la vista previa: Σ cantidad × costo efectivo,
 * sin redondeos intermedios. Una línea sin precio deja el costo incompleto:
 * nunca se trata como $0 (BR-08).
 */
export function previewRecipe(lines: RecipePreviewLine[]): RecipePreview {
  let total = new Decimal(0);
  let incomplete = false;
  let pending = false;
  const lineCosts = lines.map((line) => {
    const qty = toDec(line.quantity);
    if (line.effectiveUnitCost === null) {
      incomplete = true;
      return null;
    }
    if (qty === null || qty.lte(0)) {
      pending = true;
      return null;
    }
    const lineCost =
      line.savedLineCost != null
        ? new Decimal(line.savedLineCost)
        : qty.mul(line.effectiveUnitCost);
    total = total.add(lineCost);
    return lineCost.toFixed(2);
  });
  const cost = lines.length === 0 || incomplete || pending ? null : total.toFixed(2);
  return { lineCosts, cost, incomplete };
}

export interface MarginPreview {
  grossProfit: string;
  margin: string;
  belowMinMargin: boolean;
}

/** BR-17 (y BR-22 para la bandera): ganancia y margen estimados con el precio de venta. */
export function previewMargin(salePrice: string, cost: string, minMargin: string): MarginPreview {
  const price = new Decimal(salePrice);
  const profit = price.sub(cost);
  const margin = price.isZero() ? new Decimal(0) : profit.div(price).mul(100);
  return {
    grossProfit: profit.toFixed(2),
    margin: margin.toFixed(1),
    belowMinMargin: margin.lt(minMargin),
  };
}

export type MarginLevel = "ok" | "warn" | "bad";

/**
 * Nivel del margen para el chip de estado (DESIGN.md §8): bajo el mínimo
 * (lo decide la API sin redondear, BR-22), cerca (≤ mínimo + 5 pp) o bien.
 */
export function marginLevel(
  margin: string,
  minMargin: string,
  belowMinMargin: boolean,
): MarginLevel {
  if (belowMinMargin) return "bad";
  return new Decimal(margin).lt(new Decimal(minMargin).add(5)) ? "warn" : "ok";
}

/** Comparación exacta de dos strings decimales (para ordenar en el cliente). */
export function compareDecimal(a: string, b: string): number {
  return new Decimal(a).cmp(b);
}
