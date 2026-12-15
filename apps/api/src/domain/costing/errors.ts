export type CostingRule =
  | "BR-02"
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

/** Error de una regla del motor, listo para que la capa HTTP lo traduzca. */
export class CostingError extends Error {
  readonly rule: CostingRule;

  constructor(rule: CostingRule, message: string) {
    super(message);
    this.name = "CostingError";
    this.rule = rule;
  }
}
