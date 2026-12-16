import { ApiRequestError } from "./api";

/**
 * Traduce un error de la API a una frase que diga qué pasó y cómo seguir
 * (DESIGN.md, heurística "Ayuda ante errores"). Los mensajes de negocio
 * (409, 422) ya vienen en español claro desde la API y se respetan.
 */
export function describeError(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 0) {
      return "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo otra vez.";
    }
    if (error.status === 403) return "Tu rol no tiene permiso para hacer esto.";
    if (error.status === 404) return "Ya no existe: puede que alguien lo haya borrado.";
    if (error.status >= 500) {
      return "El servidor tuvo un problema. Inténtalo otra vez en un momento.";
    }
    const first = error.details?.[0];
    if (error.status === 400 && first?.rule) return cleanRuleMessage(first.message);
    return cleanRuleMessage(error.message);
  }
  return "Algo salió mal. Inténtalo otra vez.";
}

/** Errores de campo (`details[].path`) de un 400, por nombre de campo. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiRequestError) || !error.details) return {};
  const out: Record<string, string> = {};
  for (const detail of error.details) {
    if (detail.path && !Object.hasOwn(out, detail.path))
      out[detail.path] = cleanRuleMessage(detail.message);
  }
  return out;
}

/**
 * Reparte los errores de campo entre los campos que el formulario muestra.
 * Lo que no corresponde a ningún campo visible no se pierde: vuelve en
 * `rest` para mostrarlo como error del formulario. Si la API no mandó
 * detalles por campo, `rest` es el mensaje general.
 */
export function splitFieldErrors<K extends string>(
  error: unknown,
  fields: Partial<Record<string, K>>,
): { byField: Partial<Record<K, string>>; rest: string | undefined } {
  const all = fieldErrors(error);
  const byField: Partial<Record<K, string>> = {};
  const unmatched: string[] = [];
  for (const [path, message] of Object.entries(all)) {
    const field = Object.hasOwn(fields, path) ? fields[path] : undefined;
    if (field && byField[field] === undefined) byField[field] = message;
    else if (!field) unmatched.push(message);
  }
  if (Object.keys(all).length === 0) return { byField, rest: describeError(error) };
  return { byField, rest: unmatched.length > 0 ? unmatched.join(" ") : undefined };
}

/** ¿Es un error con este estado HTTP? */
export function isStatus(error: unknown, status: number): error is ApiRequestError {
  return error instanceof ApiRequestError && error.status === status;
}

/** Quita la cita de la regla "(BR-05)" del final: es para el equipo, no para la cocina. */
export function cleanRuleMessage(message: string): string {
  return message.replace(/\s*\(BR-[\w-]+\)\.?$/, ".").replace(/\.\.$/, ".");
}
