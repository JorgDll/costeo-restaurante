/** Reloj inyectable: las pruebas lo fijan para probar "hoy" y "el futuro" (BR-27). */
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();

/** Zona del restaurante: "hoy" es el día de calendario de Panamá, no el de UTC. */
const BUSINESS_TIME_ZONE = "America/Panama";

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Día de calendario de hoy en la zona del restaurante, "AAAA-MM-DD". */
export function todayIso(now: Date): string {
  return dayFormatter.format(now);
}

/** "AAAA-MM-DD" → Date a medianoche UTC (columnas `@db.Date`). */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** Date de una columna `@db.Date` → "AAAA-MM-DD". */
export function dateToDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
