import type { BaseUnit, WasteOrigin } from "@costeo/shared";
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";

/**
 * Platos y recetas. El costo y el margen **no están aquí**: se derivan de la
 * receta y de los precios vigentes en cada consulta (BR-14), así que el
 * repositorio solo guarda lo editable (nombre, categoría, precio, estado y
 * cantidades de la receta).
 */

/** Lo que el costo de una línea necesita saber de su ingrediente. */
export interface RecipeIngredientRecord {
  id: string;
  name: string;
  baseUnit: BaseUnit;
  /** 0 ≤ merma < 100 (BR-09). */
  wastePct: string;
  wasteOrigin: WasteOrigin;
  active: boolean;
}

export interface RecipeLineRecord {
  id: string;
  ingredientId: string;
  /** Cantidad neta en unidad base, por una porción (BR-12). */
  netQuantityBase: string;
  ingredient: RecipeIngredientRecord;
}

export interface DishRecord {
  id: string;
  name: string;
  category: string;
  /** Precio de venta sin impuesto (BR-16). */
  salePrice: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Ordenadas por nombre del ingrediente; vacía si aún no tiene receta. */
  recipe: RecipeLineRecord[];
}

export interface DishCreateData {
  name: string;
  category: string;
  salePrice: string;
  active: boolean;
}

export type DishUpdateData = Partial<DishCreateData>;

export interface RecipeLineData {
  ingredientId: string;
  netQuantityBase: string;
}

export interface DishListFilter {
  /** Contiene, sin distinguir mayúsculas. */
  q?: string;
  active?: boolean;
  /** Solo los platos cuya receta usa este ingrediente. */
  usesIngredientId?: string;
}

/** El nombre del plato ya existe (restricción única en `dishes.name`). */
export class DishNameTakenError extends Error {
  constructor() {
    super("El nombre del plato ya existe.");
    this.name = "DishNameTakenError";
  }
}

/** El plato dejó de existir mientras se reemplazaba su receta (carrera, BR-45). */
export class DishNotFoundError extends Error {
  constructor() {
    super("El plato no existe.");
    this.name = "DishNotFoundError";
  }
}

/**
 * Un ingrediente de la receta se desactivó entre la validación y la transacción
 * (BR-45): la receta no se escribe. `ingredientIds` son los desactivados.
 */
export class RecipeInactiveIngredientsError extends Error {
  constructor(readonly ingredientIds: readonly string[]) {
    super("La receta incluye ingredientes desactivados.");
    this.name = "RecipeInactiveIngredientsError";
  }
}

/**
 * Acceso a datos de platos y recetas. Los servicios dependen de esta interfaz,
 * no de Prisma: las pruebas inyectan una implementación en memoria sin base de
 * datos (docs/TESTS.md).
 */
export interface DishRepository {
  /**
   * Todos los platos que cumplen el filtro, con su receta y ordenados por
   * nombre. No pagina: el orden por margen necesita el margen de todos los
   * platos y ese valor no se guarda (BR-14), así que el servicio pagina.
   */
  list(filter: DishListFilter): Promise<DishRecord[]>;
  findById(id: string): Promise<DishRecord | null>;
  /** @throws DishNameTakenError si el nombre ya existe. */
  create(data: DishCreateData): Promise<DishRecord>;
  /** `null` si no existe. @throws DishNameTakenError si el nombre nuevo ya existe. */
  update(id: string, data: DishUpdateData): Promise<DishRecord | null>;
  /**
   * Reemplaza la receta completa en una transacción: borra las líneas
   * anteriores e inserta las nuevas, de modo que nunca queda una receta a
   * medias. `null` si el plato no existe (BR-45: no se crean líneas huérfanas).
   * @throws RecipeInactiveIngredientsError si algún ingrediente está desactivado
   * al momento de escribir (BR-45); el servicio ya lo validó, esto cierra la carrera.
   */
  replaceRecipe(dishId: string, lines: readonly RecipeLineData[]): Promise<DishRecord | null>;
}

type RecipeIngredientRow = {
  id: string;
  name: string;
  baseUnit: BaseUnit;
  wastePct: { toString(): string };
  wasteOrigin: WasteOrigin;
  active: boolean;
};

type RecipeItemRow = {
  id: string;
  ingredientId: string;
  netQuantityBase: { toString(): string };
  ingredient: RecipeIngredientRow;
};

type DishRow = {
  id: string;
  name: string;
  category: string;
  salePrice: { toString(): string };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  recipeItems: RecipeItemRow[];
};

function compareByName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function toDishRecord(row: DishRow): DishRecord {
  const recipe = row.recipeItems
    .map(
      (item): RecipeLineRecord => ({
        id: item.id,
        ingredientId: item.ingredientId,
        netQuantityBase: item.netQuantityBase.toString(),
        ingredient: {
          id: item.ingredient.id,
          name: item.ingredient.name,
          baseUnit: item.ingredient.baseUnit,
          wastePct: item.ingredient.wastePct.toString(),
          wasteOrigin: item.ingredient.wasteOrigin,
          active: item.ingredient.active,
        },
      }),
    )
    // Un orden estable para la respuesta, igual en PostgreSQL y en memoria.
    .sort((a, b) => compareByName(a.ingredient, b.ingredient));
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    salePrice: row.salePrice.toString(),
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    recipe,
  };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

/** Plato leído siempre con su receta y el ingrediente de cada línea (sin N+1). */
const withRecipe = {
  include: {
    recipeItems: {
      include: {
        ingredient: {
          select: {
            id: true,
            name: true,
            baseUnit: true,
            wastePct: true,
            wasteOrigin: true,
            active: true,
          },
        },
      },
    },
  },
} as const;

/** Implementación sobre Prisma (PostgreSQL). */
export function createPrismaDishRepository(getClient: () => PrismaClient): DishRepository {
  return {
    async list({ q, active, usesIngredientId }) {
      const where: Prisma.DishWhereInput = {
        ...(q === undefined ? {} : { name: { contains: q, mode: "insensitive" } }),
        ...(active === undefined ? {} : { active }),
        // BR-15: los platos que usan un ingrediente se buscan por recipe_items (índice).
        ...(usesIngredientId === undefined
          ? {}
          : { recipeItems: { some: { ingredientId: usesIngredientId } } }),
      };
      const rows = await getClient().dish.findMany({
        where,
        orderBy: { name: "asc" },
        ...withRecipe,
      });
      return rows.map(toDishRecord);
    },
    async findById(id) {
      const row = await getClient().dish.findUnique({ where: { id }, ...withRecipe });
      return row === null ? null : toDishRecord(row);
    },
    async create(data) {
      try {
        return toDishRecord(await getClient().dish.create({ data, ...withRecipe }));
      } catch (error) {
        if (errorCode(error) === "P2002") throw new DishNameTakenError();
        throw error;
      }
    },
    async update(id, data) {
      try {
        return toDishRecord(await getClient().dish.update({ where: { id }, data, ...withRecipe }));
      } catch (error) {
        if (errorCode(error) === "P2025") return null;
        if (errorCode(error) === "P2002") throw new DishNameTakenError();
        throw error;
      }
    },
    async replaceRecipe(dishId, lines) {
      try {
        const row = await getClient().$transaction(async (tx) => {
          // Tocar el plato primero actualiza `updated_at` y bloquea su fila:
          // dos reemplazos simultáneos de la misma receta corren uno tras otro.
          await tx.dish.update({ where: { id: dishId }, data: { updatedAt: new Date() } });
          // BR-45: se revalida dentro de la transacción y las filas de los
          // ingredientes se bloquean (FOR SHARE) hasta el commit, así que nadie
          // puede desactivarlos entre esta lectura y el createMany.
          if (lines.length > 0) {
            const locked = await tx.$queryRaw<{ id: string; active: boolean }[]>`
              SELECT "id", "active" FROM "ingredients"
              WHERE "id" IN (${Prisma.join(lines.map((line) => line.ingredientId))})
              FOR SHARE
            `;
            const inactive = locked.filter((row) => !row.active).map((row) => row.id);
            if (inactive.length > 0) throw new RecipeInactiveIngredientsError(inactive);
          }
          await tx.recipeItem.deleteMany({ where: { dishId } });
          await tx.recipeItem.createMany({
            data: lines.map((line) => ({
              dishId,
              ingredientId: line.ingredientId,
              netQuantityBase: line.netQuantityBase,
            })),
          });
          return tx.dish.findUniqueOrThrow({ where: { id: dishId }, ...withRecipe });
        });
        return toDishRecord(row);
      } catch (error) {
        if (errorCode(error) === "P2025") throw new DishNotFoundError();
        throw error;
      }
    },
  };
}
