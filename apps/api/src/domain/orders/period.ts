/**
 * Periodos de los reportes de ventas y pérdidas: días de calendario de
 * **Panamá** (`America/Panama`, UTC−5 todo el año, sin horario de verano),
 * igual que "hoy" en RRHH (BR-27). `from` y `to` se incluyen completos.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Panamá no cambia de hora: la medianoche local es siempre las 05:00 UTC. */
const PANAMA_OFFSET_HOURS = 5;

function midnight(day: string): Date {
  if (!DAY.test(day)) throw new RangeError(`Fecha inválida: "${day}" (se espera AAAA-MM-DD)`);
  const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, PANAMA_OFFSET_HOURS));
  if (date.getUTCDate() !== d) throw new RangeError(`Fecha inválida: "${day}"`);
  return date;
}

/** Instantes `[start, end)` que cubren los días `from`…`to` de Panamá. */
export function panamaDayRange(from: string, to: string): { start: Date; end: Date } {
  const start = midnight(from);
  const end = midnight(to);
  end.setUTCDate(end.getUTCDate() + 1);
  if (end <= start) throw new RangeError("El fin no puede ser anterior al inicio.");
  return { start, end };
}
