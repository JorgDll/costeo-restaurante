export type CostingRule =
  | "BR-02"
  | "BR-03"
  | "BR-04"
  | "BR-05"
  | "BR-06"
  | "BR-09"
  | "BR-10"
  | "BR-13"
  | "BR-16"
  | "BR-17"
  | "BR-19"
  | "BR-21";

/**
 * Dato que provocó el error: `input` lo envió el cliente en su solicitud (la
 * capa HTTP lo traduce a 400 citando la regla) y `stored` ya está guardado en
 * la BD (su falla es un problema del servidor: 500, nunca culpa del cliente).
 * Por defecto `stored`: una ruta no marcada no puede culpar al cliente por un
 * dato que él no envió (refs #6).
 */
export type CostingErrorOrigin = "input" | "stored";

/** Error de una regla del motor, listo para que la capa HTTP lo traduzca. */
export class CostingError extends Error {
  readonly rule: CostingRule;
  readonly origin: CostingErrorOrigin;

  constructor(rule: CostingRule, message: string, origin: CostingErrorOrigin = "stored") {
    super(message);
    this.name = "CostingError";
    this.rule = rule;
    this.origin = origin;
  }
}
