import type { BaseUnit, PurchaseUnit } from "@costeo/shared";

/**
 * Formato de cifras para la interfaz (BR-01, BR-02).
 *
 * La API manda los decimales como string ya redondeados para mostrar. Aquí
 * solo se les da formato `es-PA`: el string pasa tal cual a `Intl.NumberFormat`
 * (que lo trata como decimal exacto), nunca por aritmética de punto flotante.
 */

const LOCALE = "es-PA";

type NumericInput = string | number;

/** Intl acepta strings decimales exactos (Intl.NumberFormat v3); el tipo de TS aún no lo refleja en todas las libs. */
function fmt(formatter: Intl.NumberFormat, value: NumericInput): string {
  return formatter.format(value as number);
}

const money = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const unitCost = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

const quantity = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });

const percent = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const percentLoose = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

/** Monto en USD con 2 decimales: "$1,234.56" (BR-02). */
export function formatMoney(value: NumericInput): string {
  return fmt(money, value);
}

/** Costo por unidad base con 4 decimales: "$0.0095" (BR-02). */
export function formatUnitCost(value: NumericInput): string {
  return fmt(unitCost, value);
}

/** Margen con 1 decimal: "54.4 %" (BR-02). Admite negativos. */
export function formatMargin(value: NumericInput): string {
  return `${fmt(percent, value)} %`;
}

/** Porcentaje de merma sin ceros de relleno: "12 %", "12.5 %". */
export function formatWastePct(value: NumericInput): string {
  return `${fmt(percentLoose, value)} %`;
}

const UNIT_LABELS: Record<BaseUnit | PurchaseUnit, string> = {
  G: "g",
  KG: "kg",
  ML: "ml",
  L: "L",
  U: "u",
};

/** Abreviatura de cocina de una unidad: G → "g", KG → "kg", U → "u". */
export function unitLabel(unit: BaseUnit | PurchaseUnit): string {
  return UNIT_LABELS[unit];
}

/** Nombre largo de la unidad base para formularios (BR-03). */
export const BASE_UNIT_NAMES: Record<BaseUnit, string> = {
  G: "Gramos (g) · sólidos",
  ML: "Mililitros (ml) · líquidos",
  U: "Unidades (u) · piezas",
};

/** Cantidad sin ceros de relleno, con su unidad: "250 g", "1,250.5 ml". */
export function formatQuantity(value: NumericInput, unit: BaseUnit | PurchaseUnit): string {
  return `${fmt(quantity, value)} ${unitLabel(unit)}`;
}

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Fecha de calendario "2026-12-08" → "8 dic 2026" (sin corrimiento por zona horaria). */
export function formatDate(isoDate: string): string {
  const [y = 1970, m = 1, d = 1] = isoDate.slice(0, 10).split("-").map(Number);
  return dateFormatter.format(new Date(Date.UTC(y, m - 1, d)));
}

const panamaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Panama",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Día de calendario de hoy en Panamá, "2026-12-16": el mismo "hoy" que usa la API
 * (BR-27), sin importar la zona horaria del navegador.
 */
export function todayIso(now: Date = new Date()): string {
  return panamaDay.format(now);
}
