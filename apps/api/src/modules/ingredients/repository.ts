import type { BaseUnit, PurchaseUnit, WasteOrigin } from "@costeo/shared";
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";

/**
 * Filas tal como las guarda la BD, con los decimales ya serializados como
 * string (BR-02): los servicios los convierten con el motor (`toDecimal`) y
 * nunca con `number`.
 */
export interface IngredientRecord {
  id: string;
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: PurchaseUnit;
  /** 0 ≤ merma < 100 (BR-09). */
  wastePct: string;
  /** Origen del valor de la merma (BR-11). */
  wasteOrigin: WasteOrigin;
  wasteReferenceKey: string | null;
  /** Stock mínimo en unidad base. */
  minStock: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PurchaseRecord {
  id: string;
  ingredientId: string;
  /** Fecha de compra (solo día, UTC). */
  purchasedAt: Date;
  quantity: string;
  unit: PurchaseUnit;
  totalPrice: string;
  /** Derivado al registrar (BR-05); inmutable como toda la compra (BR-07). */
  unitCostBase: string;
  supplier: string | null;
  createdById: string;
  createdAt: Date;
}

export interface IngredientCreateData {
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: PurchaseUnit;
  wastePct: string;
  wasteOrigin: WasteOrigin;
  wasteReferenceKey: string | null;
  minStock: string;
}

export type IngredientUpdateData = Partial<IngredientCreateData & { active: boolean }>;

export interface CreatePurchaseData {
  ingredientId: string;
  purchasedAt: Date;
  quantity: string;
  unit: PurchaseUnit;
  totalPrice: string;
  /** `totalPrice` ÷ (`quantity` × factor), calculado por el motor (BR-05). */
  unitCostBase: string;
  /** Cantidad en unidad base, para el movimiento ENTRADA (BR-04, BR-20). */
  quantityBase: string;
  supplier: string | null;
  createdById: string;
}

/** El nombre del ingrediente ya existe (restricción única en `ingredients.name`). */
export class IngredientNameTakenError extends Error {
  constructor() {
    super("El nombre del ingrediente ya existe.");
    this.name = "IngredientNameTakenError";
  }
}

/** La BD impidió el borrado por una clave foránea RESTRICT (uso concurrente, BR-45). */
export class IngredientInUseError extends Error {
  constructor() {
    super("El ingrediente sigue en uso.");
    this.name = "IngredientInUseError";
  }
}

/** Uso de un ingrediente en datos con historial: decide el 409 del borrado (BR-45). */
export interface IngredientUsage {
  recipeItems: number;
  purchases: number;
  movements: number;
  alerts: number;
}

/**
 * Acceso a datos de ingredientes y compras. Los servicios dependen de esta
 * interfaz, no de Prisma: las pruebas inyectan una implementación en memoria
 * sin base de datos (docs/TESTS.md).
 */
export interface IngredientRepository {
  list(page: { skip: number; take: number }): Promise<{ items: IngredientRecord[]; total: number }>;
  findById(id: string): Promise<IngredientRecord | null>;
  /** @throws IngredientNameTakenError si el nombre ya existe. */
  create(data: IngredientCreateData): Promise<IngredientRecord>;
  /** `null` si no existe. @throws IngredientNameTakenError si el nombre nuevo ya existe. */
  update(id: string, data: IngredientUpdateData): Promise<IngredientRecord | null>;
  /** Conteos de uso con historial (BR-45). */
  usage(id: string): Promise<IngredientUsage>;
  /** Borrado físico de un ingrediente sin uso. `false` si no existe. */
  remove(id: string): Promise<boolean>;
  listPurchases(
    ingredientId: string,
    page: { skip: number; take: number },
  ): Promise<{ items: PurchaseRecord[]; total: number }>;
  /** Todas las compras de los ingredientes indicados (historial, BR-07). */
  purchasesOf(ingredientIds: readonly string[]): Promise<PurchaseRecord[]>;
  /** Varios ingredientes por id en una sola consulta (p. ej. para validar una receta). Los inexistentes no aparecen. */
  findByIds(ids: readonly string[]): Promise<IngredientRecord[]>;
  /**
   * Costo vigente por ingrediente (BR-06) en una sola consulta: el de su
   * compra más reciente. Los ingredientes sin compras no aparecen (BR-08).
   */
  currentUnitCosts(ingredientIds: readonly string[]): Promise<Map<string, string>>;
  /**
   * Σ movimientos por ingrediente en unidad base (BR-20). Los ingredientes sin
   * movimientos no aparecen en el mapa: el servicio los trata como stock 0.
   */
  movementSums(ingredientIds: readonly string[]): Promise<Map<string, string>>;
  /**
   * Registra la compra y su movimiento ENTRADA en la misma transacción
   * (BR-20). El ingrediente debe existir (lo comprueba el servicio).
   */
  createPurchase(data: CreatePurchaseData): Promise<PurchaseRecord>;
}

/** Fila de Prisma con la forma estructural que necesita el mapeo (BR-02: toString). */
type IngredientRow = {
  id: string;
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: PurchaseUnit;
  wastePct: { toString(): string };
  wasteOrigin: WasteOrigin;
  wasteReferenceKey: string | null;
  minStock: { toString(): string };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type PurchaseRow = {
  id: string;
  ingredientId: string;
  purchasedAt: Date;
  quantity: { toString(): string };
  unit: PurchaseUnit;
  totalPrice: { toString(): string };
  unitCostBase: { toString(): string };
  supplier: string | null;
  createdById: string;
  createdAt: Date;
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

function toPurchaseRecord(row: PurchaseRow): PurchaseRecord {
  return {
    id: row.id,
    ingredientId: row.ingredientId,
    purchasedAt: row.purchasedAt,
    quantity: row.quantity.toString(),
    unit: row.unit,
    totalPrice: row.totalPrice.toString(),
    unitCostBase: row.unitCostBase.toString(),
    supplier: row.supplier,
    createdById: row.createdById,
    createdAt: row.createdAt,
  };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

/** Fila de `v_ingredient_current_cost`: costo vigente de cada ingrediente (BR-06). */
type CurrentCostRow = {
  ingredient_id: string;
  unit_cost_base: { toString(): string };
};

/** Implementación sobre Prisma (PostgreSQL). */
export function createPrismaIngredientRepository(
  getClient: () => PrismaClient,
): IngredientRepository {
  return {
    async list({ skip, take }) {
      const client = getClient();
      const [items, total] = await Promise.all([
        client.ingredient.findMany({ orderBy: { name: "asc" }, skip, take }),
        client.ingredient.count(),
      ]);
      return { items: items.map(toIngredientRecord), total };
    },
    async findById(id) {
      const row = await getClient().ingredient.findUnique({ where: { id } });
      return row === null ? null : toIngredientRecord(row);
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      const rows = await getClient().ingredient.findMany({ where: { id: { in: [...ids] } } });
      return rows.map(toIngredientRecord);
    },
    async create(data) {
      try {
        return toIngredientRecord(await getClient().ingredient.create({ data }));
      } catch (error) {
        if (errorCode(error) === "P2002") throw new IngredientNameTakenError();
        throw error;
      }
    },
    async update(id, data) {
      try {
        const updated = await getClient().ingredient.update({ where: { id }, data });
        return toIngredientRecord(updated);
      } catch (error) {
        if (errorCode(error) === "P2025") return null;
        if (errorCode(error) === "P2002") throw new IngredientNameTakenError();
        throw error;
      }
    },
    async usage(id) {
      const client = getClient();
      const [recipeItems, purchases, movements, alerts] = await Promise.all([
        client.recipeItem.count({ where: { ingredientId: id } }),
        client.purchase.count({ where: { ingredientId: id } }),
        client.inventoryMovement.count({ where: { ingredientId: id } }),
        client.alert.count({ where: { ingredientId: id } }),
      ]);
      return { recipeItems, purchases, movements, alerts };
    },
    async remove(id) {
      try {
        await getClient().ingredient.delete({ where: { id } });
        return true;
      } catch (error) {
        if (errorCode(error) === "P2025") return false;
        // Carrera con un alta de receta/compra: la BD lo impide (RESTRICT, BR-45).
        if (errorCode(error) === "P2003") throw new IngredientInUseError();
        throw error;
      }
    },
    async listPurchases(ingredientId, { skip, take }) {
      const client = getClient();
      const where = { ingredientId };
      const [items, total] = await Promise.all([
        client.purchase.findMany({
          where,
          // Historial: de la compra más reciente a la más antigua (BR-07).
          orderBy: [{ purchasedAt: "desc" }, { createdAt: "desc" }],
          skip,
          take,
        }),
        client.purchase.count({ where }),
      ]);
      return { items: items.map(toPurchaseRecord), total };
    },
    async purchasesOf(ingredientIds) {
      if (ingredientIds.length === 0) return [];
      const purchases = await getClient().purchase.findMany({
        where: { ingredientId: { in: [...ingredientIds] } },
        orderBy: [{ purchasedAt: "desc" }, { createdAt: "desc" }],
      });
      return purchases.map(toPurchaseRecord);
    },
    async currentUnitCosts(ingredientIds) {
      if (ingredientIds.length === 0) return new Map();
      // BR-06 en una sola consulta, con el índice de compras: la vista trae la
      // compra más reciente de cada ingrediente (DATABASE.md §5).
      const rows = await getClient().$queryRaw<CurrentCostRow[]>`
        SELECT "ingredient_id", "unit_cost_base"
        FROM "v_ingredient_current_cost"
        WHERE "ingredient_id" IN (${Prisma.join([...ingredientIds])})
      `;
      return new Map(rows.map((row) => [row.ingredient_id, row.unit_cost_base.toString()]));
    },
    async movementSums(ingredientIds) {
      if (ingredientIds.length === 0) return new Map();
      const rows = await getClient().inventoryMovement.groupBy({
        by: ["ingredientId"],
        where: { ingredientId: { in: [...ingredientIds] } },
        _sum: { quantityBase: true },
      });
      return new Map(
        rows.map((row) => [row.ingredientId, row._sum.quantityBase?.toString() ?? "0"]),
      );
    },
    async createPurchase(data) {
      const { quantityBase, ...purchase } = data;
      // BR-20: la compra y su ENTRADA de inventario se registran juntas:
      // si algo falla, no queda compra sin stock ni stock sin compra.
      const created = await getClient().$transaction(async (tx) => {
        const row = await tx.purchase.create({ data: purchase });
        await tx.inventoryMovement.create({
          data: {
            ingredientId: data.ingredientId,
            type: "ENTRADA",
            quantityBase,
            reason: data.supplier === null ? "Compra" : `Compra a ${data.supplier}`,
            purchaseId: row.id,
            createdById: data.createdById,
            // La ENTRADA ocurre al registrar la compra (cuando entra al sistema).
            occurredAt: new Date(),
          },
        });
        return row;
      });
      return toPurchaseRecord(created);
    },
  };
}
