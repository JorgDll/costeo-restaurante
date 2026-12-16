import type { BaseUnit, MovementType } from "@costeo/shared";
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { Decimal } from "../../domain/costing/decimal";
import type { IngredientRecord } from "../ingredients/repository";

/** Movimiento de inventario con los decimales como string (BR-02). */
export interface MovementRecord {
  id: string;
  ingredientId: string;
  type: MovementType;
  /** Con signo (ENTRADA > 0, salidas < 0, AJUSTE ≠ 0), en unidad base. */
  quantityBase: string;
  reason: string;
  purchaseId: string | null;
  orderLineId: string | null;
  createdById: string;
  occurredAt: Date;
}

/** Línea del kardex: el movimiento y el saldo justo después de él. */
export interface KardexRecord extends MovementRecord {
  balanceAfter: string;
}

/** Ingrediente con su stock actual (Σ movimientos, BR-20). */
export interface StockEntry {
  ingredient: IngredientRecord;
  stock: string;
}

/** Movimiento por crear. La cantidad llega ya en unidad base y con su signo. */
export interface NewMovement {
  ingredientId: string;
  type: Exclude<MovementType, "ENTRADA">;
  /** Con signo y en unidad base. Las salidas son negativas. */
  quantityBase: string;
  reason: string;
  /** Obligatorio en `SALIDA_PREPARACION` (BR-21); si no, `null`. */
  orderLineId?: string | null;
  createdById: string;
}

/**
 * Transacción en curso que `recordMovements` presta a `withinTransaction`.
 * En PostgreSQL trae el cliente transaccional de Prisma; en el repositorio
 * en memoria va vacía (allí cada operación ya es atómica).
 */
export interface TransactionContext {
  readonly prisma?: Prisma.TransactionClient;
}

export interface RecordOptions {
  /**
   * Los movimientos manuales no admiten un ingrediente desactivado (BR-45);
   * la salida por preparación de una orden sí podría necesitarlo.
   */
  requireActive: boolean;
  /**
   * Escritura extra en la **misma** transacción, después de comprobar el
   * stock (BR-21b) y de guardar los movimientos y antes del commit. Si lanza,
   * se revierte todo: ni movimientos ni lo que hizo. Lo usan las órdenes para
   * pasar la línea a `EN_COCINA` junto con su `SALIDA_PREPARACION` (BR-21,
   * AC-S4-03).
   */
  withinTransaction?: (tx: TransactionContext) => Promise<void>;
}

/** Un ingrediente que no alcanza (BR-21b). */
export interface StockShortage {
  ingredientId: string;
  name: string;
  baseUnit: BaseUnit;
  /** Lo que la solicitud saca en total del ingrediente, en unidad base. */
  required: string;
  /** Lo que hay antes de aplicar la solicitud. */
  available: string;
}

/** Stock antes y después de aplicar los movimientos, por ingrediente. */
export interface StockChange {
  ingredientId: string;
  before: string;
  after: string;
}

export interface RecordResult {
  movements: MovementRecord[];
  changes: StockChange[];
}

/** Algún ingrediente quedaría con stock negativo (BR-21b): no se guardó nada. */
export class InsufficientStockError extends Error {
  constructor(readonly shortages: readonly StockShortage[]) {
    super("El stock no alcanza.");
    this.name = "InsufficientStockError";
  }
}

/** El ingrediente no existe. */
export class InventoryIngredientNotFoundError extends Error {
  constructor(readonly ingredientId: string) {
    super("No existe el ingrediente.");
    this.name = "InventoryIngredientNotFoundError";
  }
}

/** El ingrediente está desactivado y no admite el movimiento (BR-45). */
export class InventoryIngredientInactiveError extends Error {
  constructor(readonly ingredientId: string) {
    super("El ingrediente está desactivado.");
    this.name = "InventoryIngredientInactiveError";
  }
}

/**
 * Acceso a datos del inventario. Los servicios dependen de esta interfaz, no
 * de Prisma: las pruebas inyectan una implementación en memoria.
 */
export interface InventoryRepository {
  /** Todos los ingredientes con su stock, ordenados por nombre. */
  listStock(): Promise<StockEntry[]>;
  findStock(ingredientId: string): Promise<StockEntry | null>;
  /**
   * Kardex del ingrediente, del movimiento más reciente al más antiguo, con
   * el saldo acumulado tras cada uno.
   */
  listKardex(
    ingredientId: string,
    page: { skip: number; take: number },
  ): Promise<{ items: KardexRecord[]; total: number }>;
  /**
   * Registra los movimientos **todos o ninguno** en una sola transacción y
   * garantiza BR-21b contra carreras: bloquea las filas de los ingredientes
   * involucrados (en orden de id, sin interbloqueos), lee su stock ya con el
   * bloqueo y rechaza la solicitud completa si alguno quedaría bajo 0.
   *
   * @throws InventoryIngredientNotFoundError un ingrediente no existe.
   * @throws InventoryIngredientInactiveError `requireActive` y está desactivado.
   * @throws InsufficientStockError alguno quedaría con stock negativo.
   */
  recordMovements(entries: readonly NewMovement[], options: RecordOptions): Promise<RecordResult>;
}

type IngredientRow = {
  id: string;
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: IngredientRecord["defaultPurchaseUnit"];
  wastePct: { toString(): string };
  wasteOrigin: IngredientRecord["wasteOrigin"];
  wasteReferenceKey: string | null;
  minStock: { toString(): string };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function toIngredientRecord(row: IngredientRow): IngredientRecord {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    baseUnit: row.baseUnit,
    defaultPurchaseUnit: row.defaultPurchaseUnit,
    wastePct: row.wastePct.toString(),
    wasteOrigin: row.wasteOrigin,
    wasteReferenceKey: row.wasteReferenceKey,
    minStock: row.minStock.toString(),
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type MovementRow = {
  id: string;
  ingredientId: string;
  type: MovementType;
  quantityBase: { toString(): string };
  reason: string;
  purchaseId: string | null;
  orderLineId: string | null;
  createdById: string;
  occurredAt: Date;
};

function toMovementRecord(row: MovementRow): MovementRecord {
  return {
    id: row.id,
    ingredientId: row.ingredientId,
    type: row.type,
    quantityBase: row.quantityBase.toString(),
    reason: row.reason,
    purchaseId: row.purchaseId,
    orderLineId: row.orderLineId,
    createdById: row.createdById,
    occurredAt: row.occurredAt,
  };
}

/** Fila cruda del kardex (consulta con función de ventana). */
type KardexRow = {
  id: string;
  ingredient_id: string;
  type: MovementType;
  quantity_base: { toString(): string };
  reason: string;
  purchase_id: string | null;
  order_line_id: string | null;
  created_by: string;
  occurred_at: Date;
  balance_after: { toString(): string };
};

/** Implementación sobre Prisma (PostgreSQL). */
export function createPrismaInventoryRepository(
  getClient: () => PrismaClient,
): InventoryRepository {
  return {
    async listStock() {
      const client = getClient();
      const [ingredients, sums] = await Promise.all([
        client.ingredient.findMany({ orderBy: { name: "asc" } }),
        // Misma suma que la vista `v_ingredient_stock` (BR-20), sin el join.
        client.inventoryMovement.groupBy({
          by: ["ingredientId"],
          _sum: { quantityBase: true },
        }),
      ]);
      const stock = new Map(sums.map((row) => [row.ingredientId, row._sum.quantityBase]));
      return ingredients.map((row) => ({
        ingredient: toIngredientRecord(row),
        stock: stock.get(row.id)?.toString() ?? "0",
      }));
    },

    async findStock(ingredientId) {
      const client = getClient();
      const row = await client.ingredient.findUnique({ where: { id: ingredientId } });
      if (row === null) return null;
      const sum = await client.inventoryMovement.aggregate({
        where: { ingredientId },
        _sum: { quantityBase: true },
      });
      return {
        ingredient: toIngredientRecord(row),
        stock: sum._sum.quantityBase?.toString() ?? "0",
      };
    },

    async listKardex(ingredientId, { skip, take }) {
      const client = getClient();
      // El saldo es la suma acumulada en orden cronológico; se calcula en la
      // BD con una ventana sobre **todo** el historial y se pagina después,
      // así cada página trae el saldo correcto (BR-20).
      const [rows, total] = await Promise.all([
        client.$queryRaw<KardexRow[]>`
          SELECT "id", "ingredient_id", "type"::text AS "type", "quantity_base", "reason",
                 "purchase_id", "order_line_id", "created_by", "occurred_at", "balance_after"
          FROM (
            SELECT m.*,
                   SUM(m."quantity_base") OVER (
                     ORDER BY m."occurred_at", m."created_at", m."id"
                   ) AS "balance_after"
            FROM "inventory_movements" m
            WHERE m."ingredient_id" = ${ingredientId}::uuid
          ) AS ledger
          ORDER BY "occurred_at" DESC, "created_at" DESC, "id" DESC
          OFFSET ${skip} LIMIT ${take}
        `,
        client.inventoryMovement.count({ where: { ingredientId } }),
      ]);
      return {
        total,
        items: rows.map((row) => ({
          id: row.id,
          ingredientId: row.ingredient_id,
          type: row.type,
          quantityBase: row.quantity_base.toString(),
          reason: row.reason,
          purchaseId: row.purchase_id,
          orderLineId: row.order_line_id,
          createdById: row.created_by,
          occurredAt: row.occurred_at,
          balanceAfter: row.balance_after.toString(),
        })),
      };
    },

    async recordMovements(entries, options) {
      const ids = [...new Set(entries.map((entry) => entry.ingredientId))].sort();
      return getClient().$transaction(async (tx) => {
        // BR-21b contra carreras (FOR NO KEY UPDATE: serializa a quien mueve el
        // mismo ingrediente sin frenar las compras, cuya FK solo pide KEY SHARE): se bloquean las filas de los ingredientes
        // (en orden de id: dos solicitudes que comparten ingredientes nunca
        // se esperan en círculo) y SOLO ENTONCES se lee el stock. Una
        // solicitud simultánea espera aquí hasta el commit de la anterior y
        // ve su saldo ya actualizado. READ COMMITTED: cada consulta nueva
        // toma una instantánea nueva, así que la suma ve ese commit.
        // Sin movimientos (solo `withinTransaction`) no hay filas que bloquear.
        const locked =
          ids.length === 0
            ? []
            : await tx.$queryRaw<
                { id: string; name: string; base_unit: BaseUnit; active: boolean }[]
              >`
          SELECT "id", "name", "base_unit", "active" FROM "ingredients"
          WHERE "id" IN (${Prisma.join(ids)})
          ORDER BY "id"
          FOR NO KEY UPDATE
        `;
        const byId = new Map(locked.map((row) => [row.id, row]));
        for (const id of ids) {
          const row = byId.get(id);
          if (row === undefined) throw new InventoryIngredientNotFoundError(id);
          if (options.requireActive && !row.active) throw new InventoryIngredientInactiveError(id);
        }

        const sums = await tx.inventoryMovement.groupBy({
          by: ["ingredientId"],
          where: { ingredientId: { in: ids } },
          _sum: { quantityBase: true },
        });
        const stockBefore = new Map(
          sums.map((row) => [
            row.ingredientId,
            new Decimal(row._sum.quantityBase?.toString() ?? "0"),
          ]),
        );

        const delta = new Map<string, Decimal>();
        for (const entry of entries) {
          delta.set(
            entry.ingredientId,
            (delta.get(entry.ingredientId) ?? new Decimal(0)).plus(entry.quantityBase),
          );
        }
        const changes: StockChange[] = [];
        const shortages: StockShortage[] = [];
        for (const id of ids) {
          const before = stockBefore.get(id) ?? new Decimal(0);
          const change = delta.get(id) ?? new Decimal(0);
          const after = before.plus(change);
          changes.push({ ingredientId: id, before: before.toString(), after: after.toString() });
          if (after.isNegative()) {
            const row = byId.get(id);
            shortages.push({
              ingredientId: id,
              name: row?.name ?? id,
              baseUnit: row?.base_unit ?? "U",
              required: change.negated().toString(),
              available: before.toString(),
            });
          }
        }
        // Se lanza dentro de la transacción: Prisma la revierte y no queda
        // ningún movimiento parcial.
        if (shortages.length > 0) throw new InsufficientStockError(shortages);

        // Una marca de tiempo distinta por fila (+1 ms cada una): `created_at`
        // vale igual dentro de una transacción y el kardex desempataría por un
        // UUID aleatorio; así el orden de inserción es el orden del kardex.
        const startedAt = Date.now();
        const created: MovementRecord[] = [];
        for (const [index, entry] of entries.entries()) {
          const occurredAt = new Date(startedAt + index);
          const row = await tx.inventoryMovement.create({
            data: {
              ingredientId: entry.ingredientId,
              type: entry.type,
              quantityBase: entry.quantityBase,
              reason: entry.reason,
              orderLineId: entry.orderLineId ?? null,
              createdById: entry.createdById,
              occurredAt,
            },
          });
          created.push(toMovementRecord(row));
        }
        // Lo que deba cambiar junto con los movimientos (p. ej. la línea de
        // orden que pasa a EN_COCINA): si lanza, Prisma revierte todo.
        await options.withinTransaction?.({ prisma: tx });
        return { movements: created, changes };
      });
    },
  };
}
