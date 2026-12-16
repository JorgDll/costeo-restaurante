import { Decimal, type DecimalInput, nonNegativeDecimal } from "../costing/decimal";
import { CostingError } from "../costing/errors";

/**
 * Totales de la factura simulada (BR-34, BR-35). Función pura: recibe los
 * valores congelados de las líneas (precio y costo al pasar a "En cocina") y
 * la configuración vigente al emitir.
 *
 * - Línea: `lineSubtotal = porciones × precio unitario` (el precio tiene 2
 *   decimales, así que es exacto en centavos) y `lineCost = porciones ×
 *   costo unitario` con la precisión del costo congelado (`numeric(14,6)`).
 * - `subtotal = Σ lineSubtotal` (sin impuesto, BR-16).
 * - Impuesto: **0 %** si el local no vende alcohol (comida exenta); si vende,
 *   la tasa configurada (7 % por defecto, ITBMS). La factura guarda la tasa
 *   aplicada.
 * - `taxAmount` se redondea a centavos half-up (BR-02) **una sola vez**,
 *   sobre el subtotal: es el monto cobrado y su columna es `numeric(12,2)`.
 *   `total = subtotal + taxAmount`, así el documento siempre cuadra.
 */

export interface InvoiceLineInput {
  readonly portions: number;
  /** Precio unitario congelado, sin impuesto. */
  readonly unitPrice: DecimalInput;
  /** Costo por porción congelado. */
  readonly unitCost: DecimalInput;
}

export interface InvoiceTaxSettings {
  readonly sellsAlcohol: boolean;
  /** Tasa configurada en `settings` (0 a 100). */
  readonly taxRatePct: DecimalInput;
}

export interface InvoiceLineTotals {
  readonly lineSubtotal: Decimal;
  readonly lineCost: Decimal;
}

export interface InvoiceTotals {
  readonly lines: readonly InvoiceLineTotals[];
  readonly subtotal: Decimal;
  /** Tasa aplicada (0 si es exenta). */
  readonly taxRatePct: Decimal;
  readonly taxAmount: Decimal;
  readonly total: Decimal;
  /** Σ costo congelado de las líneas (para la ganancia, BR-38). */
  readonly cost: Decimal;
}

/** BR-34: tasa que se aplica según venda o no bebidas alcohólicas. */
export function applicableTaxRate(settings: InvoiceTaxSettings): Decimal {
  if (!settings.sellsAlcohol) return new Decimal(0);
  const rate = nonNegativeDecimal(settings.taxRatePct, "taxRatePct", "BR-02");
  if (rate.greaterThan(100)) {
    throw new CostingError("BR-02", "taxRatePct no puede pasar de 100");
  }
  return rate;
}

export function calculateInvoiceTotals(
  lines: readonly InvoiceLineInput[],
  settings: InvoiceTaxSettings,
): InvoiceTotals {
  let subtotal = new Decimal(0);
  let cost = new Decimal(0);
  const computed = lines.map((line): InvoiceLineTotals => {
    if (!Number.isInteger(line.portions) || line.portions <= 0) {
      throw new CostingError("BR-02", "portions debe ser un entero mayor que cero");
    }
    const unitPrice = nonNegativeDecimal(line.unitPrice, "unitPrice", "BR-02");
    const unitCost = nonNegativeDecimal(line.unitCost, "unitCost", "BR-02");
    const lineSubtotal = unitPrice.times(line.portions);
    const lineCost = unitCost.times(line.portions);
    subtotal = subtotal.plus(lineSubtotal);
    cost = cost.plus(lineCost);
    return { lineSubtotal, lineCost };
  });
  const taxRatePct = applicableTaxRate(settings);
  const taxAmount = subtotal
    .times(taxRatePct)
    .dividedBy(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    lines: computed,
    subtotal,
    taxRatePct,
    taxAmount,
    total: subtotal.plus(taxAmount),
    cost,
  };
}
