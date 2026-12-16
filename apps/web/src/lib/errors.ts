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
    if (error.status === 400 && first) {
      return first.rule ? cleanRuleMessage(first.message) : error.message;
    }
    return error.message;
  }
  return "Algo salió mal. Inténtalo otra vez.";
}

/** Errores de campo (`details[].path`) de un 400, por nombre de campo. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiRequestError) || !error.details) return {};
  const out: Record<string, string> = {};
  for (const detail of error.details) {
    if (detail.path && !(detail.path in out)) out[detail.path] = cleanRuleMessage(detail.message);
  }
  return out;
}

/** ¿Es un error con este estado HTTP? */
export function isStatus(error: unknown, status: number): error is ApiRequestError {
  return error instanceof ApiRequestError && error.status === status;
}

/** Quita la cita de la regla "(BR-05)" del final: es para el equipo, no para la cocina. */
function cleanRuleMessage(message: string): string {
  return message.replace(/\s*\(BR-[\w-]+\)\.?$/, ".").replace(/\.\.$/, ".");
}
