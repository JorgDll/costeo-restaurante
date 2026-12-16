import type { MovementType, StockStatus } from "@costeo/shared";

/** Estado del stock en palabras de cocina (BR-23). */
export const STATUS_LABEL: Record<StockStatus, string> = {
  OK: "Suficiente",
  BAJO: "Stock bajo",
  SIN_STOCK: "Sin stock",
};

/** Tipo de movimiento en palabras de cocina (BR-20). */
export const MOVEMENT_LABEL: Record<MovementType, string> = {
  ENTRADA: "Compra",
  SALIDA_PREPARACION: "Preparación",
  SALIDA_MERMA: "Merma",
  AJUSTE: "Ajuste",
};

const dateTime = new Intl.DateTimeFormat("es-PA", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  // Hora de Panamá fija (UTC-5, sin horario de verano): igual en toda pantalla y prueba.
  timeZone: "America/Panama",
});

/** Instante ISO → "8 dic, 2:01 p. m." */
export function formatMovementDate(iso: string): string {
  return dateTime.format(new Date(iso));
}
