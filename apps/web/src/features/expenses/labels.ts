import type { ExpenseCategory, Periodicity } from "@costeo/shared";

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  ALQUILER: "Alquiler",
  ELECTRICIDAD: "Electricidad",
  GAS: "Gas",
  AGUA: "Agua",
  INTERNET: "Internet y teléfono",
  OTROS: "Otros",
};

export const PERIODICITY_LABEL: Record<Periodicity, string> = {
  MENSUAL: "Cada mes",
  ANUAL: "Una vez al año",
};
