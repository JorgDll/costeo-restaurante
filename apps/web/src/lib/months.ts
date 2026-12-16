/**
 * Meses de calendario "2026-12" para planilla y gastos fijos. Se manejan como
 * texto: así no hay corrimientos por zona horaria (BR-28, BR-30).
 */

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

const monthFormatter = new Intl.DateTimeFormat("es-PA", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Mes de una fecha local: "2026-12" para el 16 de diciembre de 2026. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Mueve el mes `delta` posiciones: ("2026-12", 1) → "2027-01". */
export function shiftMonth(month: string, delta: number): string {
  const match = MONTH.exec(month);
  if (!match) throw new RangeError(`Mes inválido: "${month}"`);
  const index = Number(match[1]) * 12 + (Number(match[2]) - 1) + delta;
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "2026-12" → "diciembre de 2026". */
export function formatMonth(month: string): string {
  const match = MONTH.exec(month);
  if (!match) return month;
  return monthFormatter.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

/** Primer día de un mes: "2026-12" → "2026-12-01". */
export function monthStart(month: string): string {
  return `${month}-01`;
}
