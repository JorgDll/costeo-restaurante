import type { PayType } from "@costeo/shared";

export const PAY_TYPE_LABEL: Record<PayType, string> = {
  FIJO: "Salario fijo",
  POR_HORA: "Por hora",
};

const hoursFormatter = new Intl.NumberFormat("es-PA", { maximumFractionDigits: 3 });

/** Horas sin ceros de relleno: "8 h", "8.5 h". El string decimal pasa tal cual a Intl (BR-02). */
export function formatHours(value: string): string {
  return `${hoursFormatter.format(value as unknown as number)} h`;
}
