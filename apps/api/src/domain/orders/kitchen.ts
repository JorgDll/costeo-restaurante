import { calculateGrossConsumption } from "../costing/consumption";
import { Decimal, type DecimalInput } from "../costing/decimal";
import { calculateDishCost } from "../costing/dish-cost";

/**
 * Lo que pasa al enviar líneas a cocina (BR-21, BR-35, BR-36), como
 * funciones puras: qué platos se pueden ordenar, qué precio y costo se
 * congelan y cuánto sale de cada ingrediente. El servicio lee los datos y
 * escribe todo en una sola transacción.
 */

/** Lo que el dominio necesita de un plato para ordenarlo o enviarlo a cocina. */
export interface OrderableDish {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly salePrice: DecimalInput;
  readonly recipe: readonly {
    readonly ingredientId: string;
    readonly ingredientName: string;
    readonly netQuantityBase: DecimalInput;
    readonly wastePct: DecimalInput;
  }[];
}

/** Por qué un plato no se puede ordenar (BR-36). */
export interface DishProblem {
  readonly dishId: string;
  /** `null` si el plato no existe. */
  readonly name: string | null;
  readonly problem: "NO_EXISTE" | "INACTIVO" | "COSTO_INCOMPLETO";
  /** Ingredientes sin precio cuando el costo está incompleto (BR-08). */
  readonly missing: readonly string[];
}

/** Algún plato no es activo con costo completo (BR-36). */
export class DishNotOrderableError extends Error {
  readonly rule = "BR-36" as const;
  constructor(readonly problems: readonly DishProblem[]) {
    super("Solo se pueden ordenar platos activos con costo completo (BR-36).");
    this.name = "DishNotOrderableError";
  }
}

function costOf(dish: OrderableDish, unitCosts: ReadonlyMap<string, string>) {
  return calculateDishCost(
    dish.recipe.map((line) => ({
      ingredientId: line.ingredientId,
      ingredientName: line.ingredientName,
      netQuantityBase: line.netQuantityBase,
      // BR-08: sin precio no hay costo; null nunca equivale a $0.
      unitCostBase: unitCosts.get(line.ingredientId) ?? null,
      wastePct: line.wastePct,
    })),
  );
}

/**
 * BR-36: solo se ordenan, se envían a cocina y se facturan platos **activos
 * con costo completo** (BR-08). Un plato activo siempre tiene receta (BR-12),
 * pero si no la tuviera también es "incompleto".
 *
 * @throws DishNotOrderableError con un problema por cada plato rechazado.
 */
export function assertOrderable(
  dishIds: readonly string[],
  dishes: ReadonlyMap<string, OrderableDish>,
  unitCosts: ReadonlyMap<string, string>,
): void {
  const problems: DishProblem[] = [];
  for (const dishId of new Set(dishIds)) {
    const dish = dishes.get(dishId);
    if (dish === undefined) {
      problems.push({ dishId, name: null, problem: "NO_EXISTE", missing: [] });
      continue;
    }
    if (!dish.active) {
      problems.push({ dishId, name: dish.name, problem: "INACTIVO", missing: [] });
      continue;
    }
    const cost = costOf(dish, unitCosts);
    if (cost.costStatus !== "COMPLETO" || dish.recipe.length === 0) {
      problems.push({
        dishId,
        name: dish.name,
        problem: "COSTO_INCOMPLETO",
        missing: cost.missing.map((m) => m.name),
      });
    }
  }
  if (problems.length > 0) throw new DishNotOrderableError(problems);
}

/** Una línea por enviar a cocina. */
export interface KitchenLineInput {
  readonly lineId: string;
  readonly dishId: string;
  readonly portions: number;
}

/** Valores que la línea congela (BR-35), listos para guardar. */
export interface FrozenLineValues {
  readonly lineId: string;
  /** Precio de venta sin impuesto vigente, 2 decimales (`numeric(12,2)`). */
  readonly unitPrice: string;
  /**
   * Costo por porción vigente, redondeado half-up a los 6 decimales de
   * `numeric(14,6)`: lo que se guarda es lo que se reporta (BR-02).
   */
  readonly unitCost: string;
}

/** Salida de un ingrediente por una línea (BR-21), en unidad base y con signo negativo. */
export interface ConsumptionEntry {
  readonly lineId: string;
  readonly dishName: string;
  readonly ingredientId: string;
  /** Negativo: consumo bruto = neta ÷ (1 − merma) × porciones. */
  readonly quantityBase: string;
}

export interface KitchenPlan {
  readonly frozen: readonly FrozenLineValues[];
  readonly consumption: readonly ConsumptionEntry[];
}

/**
 * Plan del paso a cocina: congela precio y costo vigentes por línea (BR-35)
 * y calcula la salida bruta de cada ingrediente (BR-21). Vuelve a exigir
 * BR-36: el plato pudo desactivarse o quedar sin precio desde que se tomó.
 *
 * @throws DishNotOrderableError si algún plato ya no es activo con costo completo.
 */
export function planKitchenSend(
  lines: readonly KitchenLineInput[],
  dishes: ReadonlyMap<string, OrderableDish>,
  unitCosts: ReadonlyMap<string, string>,
): KitchenPlan {
  assertOrderable(
    lines.map((line) => line.dishId),
    dishes,
    unitCosts,
  );
  const frozen: FrozenLineValues[] = [];
  const consumption: ConsumptionEntry[] = [];
  for (const line of lines) {
    // assertOrderable garantiza que existe, está activo y tiene costo completo.
    const dish = dishes.get(line.dishId) as OrderableDish;
    const cost = costOf(dish, unitCosts).cost as Decimal;
    frozen.push({
      lineId: line.lineId,
      unitPrice: new Decimal(dish.salePrice.toString()).toFixed(2, Decimal.ROUND_HALF_UP),
      unitCost: cost.toFixed(6, Decimal.ROUND_HALF_UP),
    });
    for (const item of dish.recipe) {
      const gross = calculateGrossConsumption({
        netQuantityBase: item.netQuantityBase,
        wastePct: item.wastePct,
        portions: String(line.portions),
      });
      consumption.push({
        lineId: line.lineId,
        dishName: dish.name,
        ingredientId: item.ingredientId,
        quantityBase: gross.negated().toString(),
      });
    }
  }
  return { frozen, consumption };
}
