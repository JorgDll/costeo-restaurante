export * from "./alerts";
export * from "./auth";
export * from "./decimal-string";
export * from "./dishes";
export * from "./fixed-expenses";
export * from "./hr";
export * from "./ingredients";
export * from "./inventory";
export * from "./orders";
export * from "./permissions";
export * from "./reports";
export * from "./roles";
export * from "./settings";
export * from "./waste-reference";

/** Códigos de error del contrato de docs/API.md (sección Errores). */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "BUSINESS_RULE",
  "RATE_LIMITED",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
