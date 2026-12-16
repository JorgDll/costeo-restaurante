/**
 * Calendario de meses para el costo operativo (BR-28, BR-30). Las fechas
 * viajan como texto ISO de día ("2026-12-08") y los meses como "2026-12":
 * así se comparan como texto y no hay corrimientos por zona horaria.
 */

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

function parseMonth(month: string): { year: number; month: number } {
  const match = MONTH.exec(month);
  if (!match) throw new RangeError(`Mes inválido: "${month}" (se espera AAAA-MM)`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

function dayNumber(day: string): number {
  if (!DAY.test(day)) throw new RangeError(`Fecha inválida: "${day}" (se espera AAAA-MM-DD)`);
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** Cantidad de días del mes ("2026-02" → 28). */
export function daysInMonth(month: string): number {
  const { year, month: m } = parseMonth(month);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

/** Primer día del mes ("2026-12" → "2026-12-01"). */
export function monthStart(month: string): string {
  parseMonth(month);
  return `${month}-01`;
}

/** Último día del mes ("2026-02" → "2026-02-28"). */
export function monthEnd(month: string): string {
  return `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
}

/** Mes ("AAAA-MM") de una fecha ISO de día. */
export function monthOf(day: string): string {
  dayNumber(day);
  return day.slice(0, 7);
}

/**
 * Días del mes dentro de [`from`, `to`], ambos extremos incluidos (BR-28).
 * `to` ausente = sin fecha de fin. Devuelve 0 si el intervalo no toca el mes.
 */
export function activeDaysInMonth(month: string, from: string, to: string | null): number {
  const start = from > monthStart(month) ? from : monthStart(month);
  const last = monthEnd(month);
  const end = to !== null && to < last ? to : last;
  if (end < start) return 0;
  return dayNumber(end) - dayNumber(start) + 1;
}
