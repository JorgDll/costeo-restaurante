import request from "supertest";
import { type Auth, crearIngredienteConPrecio, crearPlatoActivo } from "./dishes";
import { buildTestApp } from "./memory";

/**
 * Escenario de las pruebas de órdenes y facturas (datos ficticios, BR-46):
 *
 * - Carne: 5 kg a $47.50 → $0.0095/g, merma 10 %. Cebolla: 1 kg a $1.20 → $0.0012/g.
 * - Ropa vieja ($7.50): 250 g de carne y 60 g de cebolla → costo 2.710889 (BR-13).
 * - Sancocho ($5.00): 100 g de cebolla → costo 0.12.
 */
export const NOW = new Date("2026-12-10T18:00:00.000Z");

export async function ordersScenario() {
  let now = NOW;
  const ctx = await buildTestApp({}, { clock: () => now });
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const cocina: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  const carne = await crearIngredienteConPrecio(ctx.app, admin, "Carne de res", { wastePct: "10" });
  const cebolla = await crearIngredienteConPrecio(ctx.app, admin, "Cebolla", {
    purchase: { quantity: "1", unit: "KG", totalPrice: "1.20" },
  });
  const ropaVieja = await crearPlatoActivo(ctx.app, admin, "Ropa vieja", [
    { ingredientId: carne, quantity: "250" },
    { ingredientId: cebolla, quantity: "60" },
  ]);
  const sancocho = await crearPlatoActivo(
    ctx.app,
    admin,
    "Sancocho",
    [{ ingredientId: cebolla, quantity: "100" }],
    "5.00",
  );
  const stockOf = (ingredientId: string) =>
    request(ctx.app)
      .get(`/api/v1/inventory?q=`)
      .set(admin)
      .then(
        (res) =>
          (res.body.data as { ingredientId: string; stock: string }[]).find(
            (item) => item.ingredientId === ingredientId,
          )?.stock,
      );
  const movementsOf = (type: string) =>
    ctx.ingredients.allMovements().filter((movement) => movement.type === type);
  const takeOrder = (lines: { dishId: string; portions: number }[], tableLabel = "Mesa 4") =>
    request(ctx.app).post("/api/v1/orders").set(admin).send({ tableLabel, lines });
  return {
    ...ctx,
    admin,
    cocina,
    carne,
    cebolla,
    ropaVieja,
    sancocho,
    stockOf,
    movementsOf,
    takeOrder,
    setNow: (date: Date) => {
      now = date;
    },
  };
}
