import type { ReactNode } from "react";
import "./metric-card.css";

interface MetricCardProps {
  /** Título de la cifra */
  label: string;
  /** Valor formateado (string) */
  value: string;
  /** Cambio o comparación (opcional) */
  change?: string;
  /** Tipo de cambio: positivo, negativo o neutro */
  changeType?: "positive" | "negative" | "neutral";
  /** Icono opcional */
  icon?: ReactNode;
}

/**
 * Tarjeta de cifra clave (métrica).
 *
 * - Números con fuente monoespaciada y tabular-nums
 * - Montos en USD con formato es-PA (se formatean fuera)
 * - Cambio opcional con color semántico
 *
 * Uso: formatear el valor con formatCurrency() antes de pasarlo.
 */
export function MetricCard({
  label,
  value,
  change,
  changeType = "neutral",
  icon,
}: MetricCardProps) {
  return (
    <div className="metric-card">
      <div className="metric-card__header">
        <span className="metric-card__label">{label}</span>
        {icon && (
          <span className="metric-card__icon" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <div className="metric-card__value tabular">{value}</div>
      {change && (
        <div className={`metric-card__change metric-card__change--${changeType}`}>{change}</div>
      )}
    </div>
  );
}

/**
 * Formatea un número o string decimal como moneda USD con locale es-PA.
 *
 * Acepta `number` o `string` (BR-02: la API envía strings decimales de
 * Prisma.Decimal). No hace aritmética en el cliente: solo formatea.
 *
 * Ejemplo: formatCurrency("1234.56") → "$1,234.56"
 *
 * Nota: En entornos sin soporte completo de Intl (como happy-dom),
 * el formato puede variar. La implementación usa es-PA como preferencia.
 */
export function formatCurrency(amount: number | string): string {
  const num = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  return new Intl.NumberFormat("es-PA", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Formatea un número como porcentaje.
 * Ejemplo: formatPercent(0.415) → "41.5%"
 */
export function formatPercent(value: number, decimals = 1): string {
  return new Intl.NumberFormat("es-PA", {
    style: "percent",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}
