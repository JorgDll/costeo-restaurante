import type { Express } from "express";
import request from "supertest";

/**
 * Atajos de las pruebas de platos y recálculo: crean ingredientes con precio,
 * platos y recetas por la API, igual que lo haría un cliente (datos ficticios, BR-46).
 */
export interface Auth extends Record<string, string> {
  Authorization: string;
}

export interface PurchaseSpec {
  quantity: string;
  unit: string;
  totalPrice: string;
  /** Fecha de compra (solo día); por defecto `2026-12-08`. */
  purchasedAt?: string;
}

/** Crea un ingrediente (base G, compra en KG salvo que se indique) y, si hay compra, la registra. */
export async function crearIngredienteConPrecio(
  app: Express,
  auth: Auth,
  name: string,
  options: { wastePct?: string; purchase?: PurchaseSpec | null } = {},
): Promise<string> {
  const created = await request(app)
    .post("/api/v1/ingredients")
    .set(auth)
    .send({
      name,
      category: "Insumos",
      baseUnit: "G",
      defaultPurchaseUnit: "KG",
      ...(options.wastePct === undefined ? {} : { wastePct: options.wastePct }),
    })
    .expect(201);
  const id = created.body.id as string;
  const purchase = options.purchase;
  if (purchase !== null) {
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        ...(purchase ?? { quantity: "5", unit: "KG", totalPrice: "47.50" }),
      })
      .expect(201);
  }
  return id;
}

/** Crea un plato (nace inactivo, BR-12) y devuelve su id. */
export async function crearPlato(
  app: Express,
  auth: Auth,
  name: string,
  salePrice = "7.50",
): Promise<string> {
  const res = await request(app)
    .post("/api/v1/dishes")
    .set(auth)
    .send({ name, category: "Platos fuertes", salePrice })
    .expect(201);
  return res.body.id as string;
}

/** Reemplaza la receta del plato con líneas en gramos. */
export function ponerReceta(
  app: Express,
  auth: Auth,
  dishId: string,
  lines: { ingredientId: string; quantity: string }[],
) {
  return request(app)
    .put(`/api/v1/dishes/${dishId}/recipe`)
    .set(auth)
    .send({ lines: lines.map((line) => ({ ...line, unit: "G" })) });
}

/** Crea un plato con receta y lo activa para la venta. */
export async function crearPlatoActivo(
  app: Express,
  auth: Auth,
  name: string,
  lines: { ingredientId: string; quantity: string }[],
  salePrice = "7.50",
): Promise<string> {
  const id = await crearPlato(app, auth, name, salePrice);
  await ponerReceta(app, auth, id, lines).expect(200);
  await request(app).patch(`/api/v1/dishes/${id}`).set(auth).send({ active: true }).expect(200);
  return id;
}
