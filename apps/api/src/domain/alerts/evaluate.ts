import { type Decimal, type DecimalInput, serializePercentage, toDecimal } from "../costing";

/**
 * Evaluador puro de alertas (BR-22, BR-23, BR-24). No toca la BD ni envía
 * correos: dice qué hay que hacer con la alerta de un objeto dado lo que se
 * observa y si ya hay una activa. Los valores son decimales exactos (BR-02);
 * la comparación nunca se hace con el valor redondeado de presentación.
 */

/** Qué hacer con la alerta de un objeto. */
export type AlertAction =
  /** Condición cumplida y no hay alerta activa: crear una (y avisar una vez). */
  | "ACTIVATE"
  /** Condición superada y hay una alerta activa: resolverla sola. */
  | "RESOLVE"
  /** Sigue cumpliéndose y ya hay una activa (BR-24, no se duplica): solo se actualizan sus valores, sin correo. */
  | "REFRESH"
  /** Nada que hacer: no aplica o no hay dato. */
  | "NONE";

export interface AlertDecision {
  readonly action: AlertAction;
  /** Margen (%) o stock observado; `null` si no hay dato (p. ej. costo incompleto). */
  readonly observedValue: string | null;
  /** Margen mínimo (%) o stock mínimo que se compara. */
  readonly threshold: string;
  /** Texto para la alerta y el correo. */
  readonly message: string;
}

function decide(conditionMet: boolean, hasActive: boolean): AlertAction {
  if (conditionMet) return hasActive ? "REFRESH" : "ACTIVATE";
  return hasActive ? "RESOLVE" : "NONE";
}

export interface MarginAlertInput {
  readonly dishName: string;
  /** Solo los platos activos tienen alerta de margen (BR-22). */
  readonly dishActive: boolean;
  /** Margen en % (BR-17) o `null` si el costo está incompleto (BR-08). */
  readonly marginPct: DecimalInput | null;
  /** Margen mínimo configurado (BR-18). */
  readonly minMarginPct: DecimalInput;
  readonly hasActiveAlert: boolean;
}

/**
 * BR-22: se activa cuando el margen de un plato activo queda **por debajo**
 * del mínimo y se resuelve sola cuando vuelve a estar **igual o por encima**.
 *
 * Interpretaciones conservadoras:
 * - Un plato desactivado ya no se vende: su alerta activa se resuelve.
 * - Sin margen (costo incompleto, BR-08) no se puede afirmar que el margen
 *   bajó ni que se recuperó: no se activa ni se resuelve nada.
 */
export function evaluateMarginAlert(input: MarginAlertInput): AlertDecision {
  const threshold = toDecimal(input.minMarginPct);
  const thresholdText = serializePercentage(threshold);
  if (!input.dishActive) {
    return {
      action: input.hasActiveAlert ? "RESOLVE" : "NONE",
      observedValue: input.marginPct === null ? null : toDecimal(input.marginPct).toString(),
      threshold: threshold.toString(),
      message: `«${input.dishName}» ya no está activo para la venta.`,
    };
  }
  if (input.marginPct === null) {
    return {
      action: "NONE",
      observedValue: null,
      threshold: threshold.toString(),
      message: `«${input.dishName}» no tiene margen: el costo está incompleto.`,
    };
  }
  const margin: Decimal = toDecimal(input.marginPct);
  const below = margin.lessThan(threshold);
  return {
    action: decide(below, input.hasActiveAlert),
    observedValue: margin.toString(),
    threshold: threshold.toString(),
    message: below
      ? `El margen de «${input.dishName}» es ${serializePercentage(margin)} %, por debajo del mínimo de ${thresholdText} %.`
      : `El margen de «${input.dishName}» volvió a ${serializePercentage(margin)} %, igual o por encima del mínimo de ${thresholdText} %.`,
  };
}

/** Nombre corto de la unidad base para el texto de la alerta (BR-04). */
const UNIT_LABEL: Readonly<Record<string, string>> = { G: "g", ML: "ml", U: "u" };

/**
 * Cantidad para leer en una alerta o un correo, al estilo es-PA: separador de
 * miles, sin ceros de relleno y a lo sumo 3 decimales (`10000.000` → `10,000`,
 * `1250.500` → `1,250.5`). Solo presenta: la comparación usa el valor exacto.
 */
export function formatQuantityForMessage(value: DecimalInput): string {
  const fixed = toDecimal(value).toDecimalPlaces(3).toFixed(3);
  const negative = fixed.startsWith("-");
  const [intPart = "0", fracPart = ""] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = fracPart.replace(/0+$/, "");
  const text = frac ? `${grouped}.${frac}` : grouped;
  return negative && text !== "0" ? `-${text}` : text;
}

export interface StockAlertInput {
  readonly ingredientName: string;
  /** Un ingrediente desactivado no se repone: no genera alerta (BR-45). */
  readonly ingredientActive: boolean;
  /** Stock actual en unidad base (BR-20). */
  readonly stock: DecimalInput;
  readonly minStock: DecimalInput;
  readonly baseUnit: string;
  readonly hasActiveAlert: boolean;
}

/**
 * BR-23: se activa cuando el stock queda **igual o por debajo** del mínimo y
 * se resuelve sola cuando vuelve a **superarlo**. Un ingrediente desactivado
 * resuelve su alerta activa (interpretación conservadora, BR-45).
 */
export function evaluateStockAlert(input: StockAlertInput): AlertDecision {
  const stock = toDecimal(input.stock);
  const min = toDecimal(input.minStock);
  const unit = UNIT_LABEL[input.baseUnit] ?? input.baseUnit.toLowerCase();
  if (!input.ingredientActive) {
    return {
      action: input.hasActiveAlert ? "RESOLVE" : "NONE",
      observedValue: stock.toString(),
      threshold: min.toString(),
      message: `«${input.ingredientName}» está desactivado.`,
    };
  }
  const low = stock.lessThanOrEqualTo(min);
  return {
    action: decide(low, input.hasActiveAlert),
    observedValue: stock.toString(),
    threshold: min.toString(),
    message: low
      ? `El stock de «${input.ingredientName}» es ${formatQuantityForMessage(stock)} ${unit}, igual o por debajo del mínimo de ${formatQuantityForMessage(min)} ${unit}.`
      : `El stock de «${input.ingredientName}» volvió a ${formatQuantityForMessage(stock)} ${unit}, por encima del mínimo de ${formatQuantityForMessage(min)} ${unit}.`,
  };
}
