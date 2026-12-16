import type { LossReason } from "@costeo/shared";
import { Decimal, type DecimalInput, nonNegativeDecimal } from "../costing/decimal";

/**
 * Pérdidas del periodo (BR-38b): Σ porciones × costo congelado de las líneas
 * `PERDIDA`, agrupado por motivo y por plato. Es un dato aparte: no forma
 * parte del costo operativo (BR-32). Función pura.
 */

export interface LostLineInput {
  readonly dishId: string;
  readonly dishName: string;
  readonly reason: LossReason;
  readonly portions: number;
  /** Costo por porción congelado al pasar a cocina (BR-35). */
  readonly unitCost: DecimalInput;
}

export interface LossGroup<K> {
  readonly key: K;
  readonly portions: number;
  readonly cost: Decimal;
}

export interface LossSummary {
  readonly portions: number;
  readonly total: Decimal;
  /** Ordenado por costo, de mayor a menor (desempate por motivo). */
  readonly byReason: readonly LossGroup<LossReason>[];
  /** Ordenado por costo, de mayor a menor (desempate por nombre). */
  readonly byDish: readonly LossGroup<{ dishId: string; name: string }>[];
}

export function summarizeLosses(lines: readonly LostLineInput[]): LossSummary {
  const byReason = new Map<LossReason, { portions: number; cost: Decimal }>();
  const byDish = new Map<string, { name: string; portions: number; cost: Decimal }>();
  let total = new Decimal(0);
  let portions = 0;
  for (const line of lines) {
    const unitCost = nonNegativeDecimal(line.unitCost, "unitCost", "BR-02");
    const cost = unitCost.times(line.portions);
    total = total.plus(cost);
    portions += line.portions;
    const reason = byReason.get(line.reason) ?? { portions: 0, cost: new Decimal(0) };
    byReason.set(line.reason, {
      portions: reason.portions + line.portions,
      cost: reason.cost.plus(cost),
    });
    const dish = byDish.get(line.dishId) ?? {
      name: line.dishName,
      portions: 0,
      cost: new Decimal(0),
    };
    byDish.set(line.dishId, {
      name: dish.name,
      portions: dish.portions + line.portions,
      cost: dish.cost.plus(cost),
    });
  }
  return {
    portions,
    total,
    byReason: [...byReason.entries()]
      .map(([key, group]) => ({ key, ...group }))
      .sort((a, b) => b.cost.comparedTo(a.cost) || (a.key < b.key ? -1 : 1)),
    byDish: [...byDish.entries()]
      .map(([dishId, group]) => ({
        key: { dishId, name: group.name },
        portions: group.portions,
        cost: group.cost,
      }))
      .sort((a, b) => b.cost.comparedTo(a.cost) || a.key.name.localeCompare(b.key.name, "es")),
  };
}
