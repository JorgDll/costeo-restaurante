import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { IngredientEvents } from "../src/modules/ingredients/events";
import {
  type Auth,
  crearIngredienteConPrecio,
  crearPlato,
  crearPlatoActivo,
} from "./helpers/dishes";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S1-02: una compra o un cambio de merma recalcula los platos afectados
 * (BR-14, BR-15, AC-S1-08). El costo es derivado: no hay nada que reescribir,
 * la API informa los platos activos que usan el ingrediente en `affectedDishes`.
 */

async function contexto(options: Parameters<typeof buildTestApp>[1] = {}) {
  const ctx = await buildTestApp({}, options);
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const inventario: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  return { ...ctx, admin, inventario };
}

function comprar(
  app: Parameters<typeof request>[0],
  auth: Auth,
  ingredientId: string,
  totalPrice: string,
  purchasedAt = "2026-12-10",
) {
  return request(app)
    .post(`/api/v1/ingredients/${ingredientId}/purchases`)
    .set(auth)
    .send({ purchasedAt, quantity: "5", unit: "KG", totalPrice });
}

describe("IT-S1-02: la compra recalcula los platos afectados (AC-S1-08)", () => {
  it("BR-15 una compra nueva cambia el costo de los N platos que usan el ingrediente", async () => {
    const { app, admin } = await contexto();
    // Carne: $47.50 / 5 kg = $0.0095/g, merma 10 %.
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res", { wastePct: "10" });
    const cebolla = await crearIngredienteConPrecio(app, admin, "Cebolla", {
      purchase: { quantity: "1", unit: "KG", totalPrice: "1.20" },
    });
    const bistec = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const guiso = await crearPlatoActivo(app, admin, "Guiso", [
      { ingredientId: carne, quantity: "100" },
      { ingredientId: cebolla, quantity: "50" },
    ]);
    const solitario = await crearPlatoActivo(app, admin, "Ensalada", [
      { ingredientId: cebolla, quantity: "80" },
    ]);
    const antes = await request(app).get(`/api/v1/dishes/${bistec}`).set(admin).expect(200);
    expect(antes.body.cost).toBe("2.64");

    // El kilo sube: $60 por 5 kg = $0.012/g (de $0.0095/g).
    const res = await comprar(app, admin, carne, "60.00").expect(201);

    // La respuesta ya trae los platos que usan la carne con su costo nuevo.
    expect(res.body.affectedDishes).toEqual([
      { id: bistec, name: "Bistec", costStatus: "COMPLETO", cost: "3.33" },
      { id: guiso, name: "Guiso", costStatus: "COMPLETO", cost: "1.39" },
    ]);
    expect(res.body.affectedDishes.map((dish: { id: string }) => dish.id)).not.toContain(solitario);
    expect(res.body.alertsTriggered).toEqual([]);

    // BR-14: la consulta posterior coincide con lo informado (nada se guardó).
    const despues = await request(app).get(`/api/v1/dishes/${bistec}`).set(admin).expect(200);
    expect(despues.body.cost).toBe("3.33");
    const ensalada = await request(app).get(`/api/v1/dishes/${solitario}`).set(admin).expect(200);
    expect(ensalada.body.cost).toBe("0.10");
  });

  it("BR-15 solo informa los platos activos", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    const activo = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const apagado = await crearPlatoActivo(app, admin, "Churrasco", [
      { ingredientId: carne, quantity: "300" },
    ]);
    await request(app)
      .patch(`/api/v1/dishes/${apagado}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    await crearPlato(app, admin, "Sin receta");

    const res = await comprar(app, admin, carne, "60.00").expect(201);
    expect(res.body.affectedDishes.map((dish: { id: string }) => dish.id)).toEqual([activo]);
  });

  it("BR-08 la primera compra completa el costo de un plato que estaba INCOMPLETO", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res", { purchase: null });
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const antes = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(antes.body).toMatchObject({ costStatus: "INCOMPLETO", cost: null });

    const res = await comprar(app, admin, carne, "47.50").expect(201);
    expect(res.body.affectedDishes).toEqual([
      { id, name: "Bistec", costStatus: "COMPLETO", cost: "2.38" },
    ]);
  });

  it("BR-06 una compra con fecha anterior no cambia el costo vigente de los platos", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);

    // Compra más barata pero anterior a la del 2026-12-08: el vigente sigue siendo el de la fecha más reciente.
    const res = await comprar(app, admin, carne, "10.00", "2026-12-01").expect(201);
    expect(res.body.affectedDishes[0].cost).toBe("2.38");
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body.cost).toBe("2.38");
  });

  it("BR-15 INVENTARIO registra la compra y recibe los platos afectados sin precio de venta", async () => {
    const { app, admin, inventario } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    await crearPlatoActivo(app, admin, "Bistec", [{ ingredientId: carne, quantity: "250" }]);

    const res = await comprar(app, inventario, carne, "60.00").expect(201);
    expect(res.body.affectedDishes).toHaveLength(1);
    expect(Object.keys(res.body.affectedDishes[0]).sort()).toEqual([
      "cost",
      "costStatus",
      "id",
      "name",
    ]);
  });
});

describe("IT-S1-02: la merma recalcula los platos afectados (AC-S1-08)", () => {
  it("BR-15 cambiar la merma informa los platos y su costo nuevo", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res", { wastePct: "10" });
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);

    // Merma 10 % → 20 %: 250 × 0.0095 / 0.80 = 2.96875 → $2.97.
    const res = await request(app)
      .patch(`/api/v1/ingredients/${carne}`)
      .set(admin)
      .send({ wastePct: "20" })
      .expect(200);
    expect(res.body.wastePct).toBe("20.00");
    expect(res.body.affectedDishes).toEqual([
      { id, name: "Bistec", costStatus: "COMPLETO", cost: "2.97" },
    ]);
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body.cost).toBe("2.97");
  });

  it("un cambio de nombre o de stock mínimo no mueve el costo: no informa platos", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    await crearPlatoActivo(app, admin, "Bistec", [{ ingredientId: carne, quantity: "250" }]);

    const nombre = await request(app)
      .patch(`/api/v1/ingredients/${carne}`)
      .set(admin)
      .send({ name: "Carne molida" })
      .expect(200);
    expect(nombre.body.affectedDishes).toEqual([]);
    const minimo = await request(app)
      .patch(`/api/v1/ingredients/${carne}`)
      .set(admin)
      .send({ minStock: "500" })
      .expect(200);
    expect(minimo.body.affectedDishes).toEqual([]);
  });

  it("BR-15 cambiar la receta se refleja de inmediato en el costo del plato", async () => {
    const { app, admin } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res", { wastePct: "10" });
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const res = await request(app)
      .put(`/api/v1/dishes/${id}/recipe`)
      .set(admin)
      .send({ lines: [{ ingredientId: carne, quantity: "500", unit: "G" }] })
      .expect(200);
    expect(res.body.cost).toBe("5.28");
  });
});

describe("IT-S1-02: punto de extensión para las alertas (O2)", () => {
  it("un suscriptor externo se suma a los platos: ambos se ejecutan y sus resultados se combinan", async () => {
    const alerta = {
      id: "a-externa",
      type: "MARGEN_BAJO" as const,
      status: "ACTIVA" as const,
      emailSent: false,
    };
    const externo: IngredientEvents = {
      onPurchaseRegistered: vi.fn(async () => ({ alertsTriggered: [alerta] })),
      onIngredientUpdated: vi.fn(),
    };
    const { app, admin } = await contexto({ ingredientEvents: externo });
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);

    const res = await comprar(app, admin, carne, "60.00").expect(201);
    expect(externo.onPurchaseRegistered).toHaveBeenCalled();
    expect(res.body.affectedDishes.map((dish: { id: string }) => dish.id)).toEqual([id]);
    expect(res.body.alertsTriggered).toEqual([alerta]);
  });
});
