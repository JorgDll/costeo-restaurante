import type { Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { toDecimal } from "../src/domain/costing";
import type { InventoryEvents } from "../src/modules/inventory/events";
import { recordStockMovements, stockStatus } from "../src/modules/inventory/service";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S2-01: inventario (docs/TESTS.md) sobre repositorios en memoria. Cubre
 * AC-S2-01 (stock = Σ movimientos, ENTRADA junto a la compra), AC-S2-02
 * (AJUSTE sin motivo) y AC-S2-08 (stock nunca negativo, sin cambios parciales).
 */

type Auth = { Authorization: string };

async function admin(options: Parameters<typeof buildTestApp>[1] = {}) {
  const ctx = await buildTestApp({}, options);
  const token = await ctx.tokenFor(ctx.seeded.admin);
  return { ...ctx, auth: { Authorization: `Bearer ${token}` } as Auth };
}

async function crearIngrediente(
  app: Express,
  auth: Auth,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const res = await request(app)
    .post("/api/v1/ingredients")
    .set(auth)
    .send({
      name: "Carne de res",
      category: "Carnes",
      baseUnit: "G",
      defaultPurchaseUnit: "KG",
      ...overrides,
    })
    .expect(201);
  return res.body.id as string;
}

/** Compra 1 kg → 1000 g de stock (ENTRADA automática, BR-20). */
function comprar(app: Express, auth: Auth, id: string, quantity = "1", unit = "KG") {
  return request(app)
    .post(`/api/v1/ingredients/${id}/purchases`)
    .set(auth)
    .send({ purchasedAt: "2026-12-08", quantity, unit, totalPrice: "8.00" })
    .expect(201);
}

/** Fija la hora de un movimiento para un orden cronológico inequívoco. */
function fechar(movements: { occurredAt: Date }[], index: number, iso: string): void {
  const movement = movements[index];
  if (movement === undefined) throw new Error(`No hay movimiento ${index}`);
  movement.occurredAt = new Date(iso);
}

function mover(app: Express, auth: Auth, body: Record<string, unknown>) {
  return request(app).post("/api/v1/inventory/movements").set(auth).send(body);
}

describe("IT-S2-01: stock como suma de movimientos (AC-S2-01, BR-20)", () => {
  it("BR-20 una compra crea su ENTRADA y el stock es la suma de los movimientos", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "2", "KG");

    expect(ingredients.allMovements()).toMatchObject([
      { ingredientId: id, type: "ENTRADA", quantityBase: "2000" },
    ]);

    await mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "150" }).expect(201);
    await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "-50.5",
      reason: "Conteo del lunes",
    }).expect(201);

    const list = await request(app).get("/api/v1/inventory").set(auth).expect(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({
        ingredientId: id,
        name: "Carne de res",
        baseUnit: "G",
        stock: "1799.500",
        minStock: "0.000",
        status: "OK",
      }),
    ]);
  });

  it("BR-20 el kardex va del más reciente al más antiguo con el saldo acumulado y pagina", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "1", "KG");
    // Reloj fijo distinto por movimiento para un orden cronológico inequívoco.
    fechar(ingredients.allMovements(), 0, "2026-12-08T10:00:00Z");
    await mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "100" }).expect(201);
    fechar(ingredients.allMovements(), 1, "2026-12-08T11:00:00Z");
    await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "20",
      reason: "Sobrante",
    }).expect(201);
    fechar(ingredients.allMovements(), 2, "2026-12-08T12:00:00Z");

    const res = await request(app).get(`/api/v1/inventory/${id}/movements`).set(auth).expect(200);
    expect(res.body.total).toBe(3);
    expect(
      res.body.data.map((m: { type: string; quantityBase: string; balanceAfter: string }) => [
        m.type,
        m.quantityBase,
        m.balanceAfter,
      ]),
    ).toEqual([
      ["AJUSTE", "20.000", "920.000"],
      ["SALIDA_MERMA", "-100.000", "900.000"],
      ["ENTRADA", "1000.000", "1000.000"],
    ]);

    const page2 = await request(app)
      .get(`/api/v1/inventory/${id}/movements?page=2&pageSize=2`)
      .set(auth)
      .expect(200);
    expect(page2.body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0]).toMatchObject({ type: "ENTRADA", balanceAfter: "1000.000" });
  });

  it("el estado distingue OK, BAJO (≤ mínimo, BR-23) y SIN_STOCK, y el filtro lo respeta", async () => {
    const { app, auth } = await admin();
    const ok = await crearIngrediente(app, auth, { name: "Arroz", minStock: "500" });
    const bajo = await crearIngrediente(app, auth, { name: "Frijoles", minStock: "1000" });
    await crearIngrediente(app, auth, { name: "Sal", minStock: "0" });
    await comprar(app, auth, ok, "2", "KG");
    await comprar(app, auth, bajo, "1", "KG"); // 1000 g == mínimo → BAJO

    const all = await request(app).get("/api/v1/inventory").set(auth).expect(200);
    expect(
      Object.fromEntries(
        all.body.data.map((i: { name: string; status: string }) => [i.name, i.status]),
      ),
    ).toEqual({ Arroz: "OK", Frijoles: "BAJO", Sal: "SIN_STOCK" });
    expect(all.body.summary).toEqual({ ok: 1, low: 1, empty: 1 });

    const onlyLow = await request(app).get("/api/v1/inventory?status=BAJO").set(auth).expect(200);
    expect(onlyLow.body.data.map((i: { name: string }) => i.name)).toEqual(["Frijoles"]);
    expect(onlyLow.body.total).toBe(1);
    // El resumen ignora el filtro de estado para poder pintar todos los contadores.
    expect(onlyLow.body.summary).toEqual({ ok: 1, low: 1, empty: 1 });

    const search = await request(app).get("/api/v1/inventory?q=ARR").set(auth).expect(200);
    expect(search.body.data.map((i: { name: string }) => i.name)).toEqual(["Arroz"]);

    await request(app).get("/api/v1/inventory?status=RARO").set(auth).expect(400);
  });

  it("BR-45 el listado oculta los desactivados salvo includeInactive", async () => {
    const { app, auth } = await admin();
    const id = await crearIngrediente(app, auth);
    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);

    const hidden = await request(app).get("/api/v1/inventory").set(auth).expect(200);
    expect(hidden.body.data).toEqual([]);
    const shown = await request(app)
      .get("/api/v1/inventory?includeInactive=true")
      .set(auth)
      .expect(200);
    expect(shown.body.data).toHaveLength(1);
  });

  it("404 si el ingrediente del kardex no existe", async () => {
    const { app, auth } = await admin();
    await request(app)
      .get("/api/v1/inventory/0d1f9d6e-5b1c-4a6e-9d3a-0000000000ff/movements")
      .set(auth)
      .expect(404);
  });
});

describe("IT-S2-01: movimientos manuales (AC-S2-02, BR-20, BR-04)", () => {
  it("AC-S2-02 un AJUSTE sin motivo (ausente, vacío o en blanco) responde 400 y no guarda nada", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);

    for (const reason of [undefined, "", "   "]) {
      const res = await mover(app, auth, {
        ingredientId: id,
        type: "AJUSTE",
        quantity: "10",
        ...(reason === undefined ? {} : { reason }),
      }).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details).toEqual([expect.objectContaining({ path: "reason" })]);
    }
    expect(ingredients.allMovements()).toHaveLength(1);
  });

  it("BR-20 el AJUSTE puede sumar o restar y la merma guarda la salida en negativo", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "1", "KG");

    const sube = await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "30",
      reason: "Conteo: sobraban 30 g",
    }).expect(201);
    expect(sube.body.movement).toMatchObject({
      type: "AJUSTE",
      quantityBase: "30.000",
      balanceAfter: "1030.000",
      reason: "Conteo: sobraban 30 g",
    });
    expect(sube.body.item).toMatchObject({ stock: "1030.000", status: "OK" });
    expect(sube.body.alertsTriggered).toEqual([]);

    const baja = await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "-130",
      reason: "Conteo: faltaban 130 g",
    }).expect(201);
    expect(baja.body.movement).toMatchObject({ quantityBase: "-130.000", balanceAfter: "900.000" });

    const merma = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "0.5",
      unit: "KG",
      reason: "Se echó a perder",
    }).expect(201);
    // BR-04: 0.5 kg → 500 g, siempre restando.
    expect(merma.body.movement).toMatchObject({
      type: "SALIDA_MERMA",
      quantityBase: "-500.000",
      balanceAfter: "400.000",
    });
    expect(ingredients.allMovements().map((m) => m.quantityBase)).toEqual([
      "1000",
      "30.000",
      "-130.000",
      "-500.000",
    ]);
  });

  it("una merma sin motivo se registra con el motivo genérico 'Merma'", async () => {
    const { app, auth } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);
    const res = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "10",
    }).expect(201);
    expect(res.body.movement.reason).toBe("Merma");
  });

  it("valida el cuerpo: cantidad en cero, merma negativa, tipos automáticos y unidad de otra familia", async () => {
    const { app, auth } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);

    for (const body of [
      { ingredientId: id, type: "AJUSTE", quantity: "0", reason: "x" },
      { ingredientId: id, type: "AJUSTE", quantity: "-0.000", reason: "x" },
      { ingredientId: id, type: "SALIDA_MERMA", quantity: "-5" },
      { ingredientId: id, type: "ENTRADA", quantity: "5" },
      { ingredientId: id, type: "SALIDA_PREPARACION", quantity: "5" },
      { ingredientId: id, type: "SALIDA_MERMA", quantity: "1.2345" },
      { ingredientId: id, type: "SALIDA_MERMA", quantity: 5 },
      { ingredientId: "no-es-uuid", type: "SALIDA_MERMA", quantity: "5" },
    ]) {
      const res = await mover(app, auth, body).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }

    // BR-04: un ingrediente en gramos no se mueve en litros.
    const incompatible = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "1",
      unit: "L",
    }).expect(400);
    expect(incompatible.body.error.details).toEqual([expect.objectContaining({ rule: "BR-04" })]);
  });

  it("404 si el ingrediente no existe y 409 si está desactivado (BR-45), sin guardar nada", async () => {
    const { app, auth, ingredients } = await admin();
    await mover(app, auth, {
      ingredientId: "0d1f9d6e-5b1c-4a6e-9d3a-0000000000ff",
      type: "SALIDA_MERMA",
      quantity: "1",
    }).expect(404);

    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);
    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);

    const res = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "1",
    }).expect(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(ingredients.allMovements()).toHaveLength(1);
  });

  it("BR-43 el rol INVENTARIO opera y RRHH recibe 403", async () => {
    const ctx = await admin();
    const id = await crearIngrediente(ctx.app, ctx.auth);
    await comprar(ctx.app, ctx.auth, id);
    const inv = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
    const rrhh = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };

    await mover(ctx.app, inv, { ingredientId: id, type: "SALIDA_MERMA", quantity: "1" }).expect(
      201,
    );
    await mover(ctx.app, rrhh, { ingredientId: id, type: "SALIDA_MERMA", quantity: "1" }).expect(
      403,
    );
    await request(ctx.app).get("/api/v1/inventory").set(rrhh).expect(403);
    await request(ctx.app).get("/api/v1/inventory").expect(401);
  });
});

describe("IT-S2-01: el stock nunca es negativo (AC-S2-08, BR-21b)", () => {
  it("BR-21b una merma mayor que el stock responde 422 con la regla y no deja cambios", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth, { name: "Cebolla" });
    await comprar(app, auth, id, "1", "KG"); // 1000 g

    const res = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "1.5",
      unit: "KG",
    }).expect(422);
    expect(res.body.error.code).toBe("BUSINESS_RULE");
    expect(res.body.error.details).toEqual([
      {
        rule: "BR-21b",
        ingredient: "Cebolla",
        ingredientId: id,
        required: "1500.000",
        available: "1000.000",
        unit: "G",
      },
    ]);
    expect(ingredients.allMovements()).toHaveLength(1);
  });

  it("BR-21b un AJUSTE negativo que dejaría el stock bajo 0 responde 422; exactamente 0 sí se permite", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "1", "KG");

    const res = await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "-1000.001",
      reason: "Conteo",
    }).expect(422);
    expect(res.body.error.details[0]).toMatchObject({
      rule: "BR-21b",
      required: "1000.001",
      available: "1000.000",
    });
    expect(ingredients.allMovements()).toHaveLength(1);

    const cero = await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "-1000",
      reason: "Conteo: no queda nada",
    }).expect(201);
    expect(cero.body.item).toMatchObject({ stock: "0.000", status: "SIN_STOCK" });

    // Con stock 0 cualquier salida es 422.
    await mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "0.001" }).expect(
      422,
    );
  });

  it("BR-21b dos solicitudes simultáneas sobre el mismo ingrediente: solo una cabe", async () => {
    const { app, auth, ingredients } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "100", "G");

    const [a, b] = await Promise.all([
      mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "60" }),
      mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "60" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 422]);
    expect(ingredients.allMovements().map((m) => m.quantityBase)).toHaveLength(2);

    const list = await request(app).get("/api/v1/inventory").set(auth).expect(200);
    expect(list.body.data[0].stock).toBe("40.000");
  });

  it("BR-21b la función reutilizable es todo o nada: si un ingrediente no alcanza, ninguno se mueve", async () => {
    const { app, auth, ingredients, inventory, seeded } = await admin();
    const carne = await crearIngrediente(app, auth, { name: "Carne" });
    const cebolla = await crearIngrediente(app, auth, { name: "Cebolla" });
    await comprar(app, auth, carne, "1", "KG");
    await comprar(app, auth, cebolla, "100", "G");

    const linea = "0d1f9d6e-5b1c-4a6e-9d3a-0000000000aa";
    const salida = (ingredientId: string, quantityBase: string) => ({
      ingredientId,
      type: "SALIDA_PREPARACION" as const,
      quantityBase,
      reason: "Orden 1043",
      orderLineId: linea,
      createdById: seeded.admin.id,
    });

    try {
      await recordStockMovements({ inventory }, [salida(carne, "-500"), salida(cebolla, "-150")], {
        requireActive: false,
      });
      expect.unreachable("debía rechazarse por BR-21b");
    } catch (error) {
      expect(error).toMatchObject({
        statusCode: 422,
        details: [
          { rule: "BR-21b", ingredient: "Cebolla", required: "150.000", available: "100.000" },
        ],
      });
    }
    // La carne sí alcanzaba, pero no se descontó: sin cambios parciales.
    expect(ingredients.allMovements()).toHaveLength(2);

    const ok = await recordStockMovements(
      { inventory },
      [salida(carne, "-500"), salida(cebolla, "-100")],
      { requireActive: false },
    );
    expect(ok.movements).toHaveLength(2);
    expect(ok.changes).toEqual(
      expect.arrayContaining([
        { ingredientId: carne, before: "1000", after: "500" },
        { ingredientId: cebolla, before: "100", after: "0" },
      ]),
    );
  });

  it("BR-21b varias salidas del mismo ingrediente en una solicitud se suman antes de comparar", async () => {
    const { app, auth, ingredients, inventory, seeded } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "100", "G");
    const linea = "0d1f9d6e-5b1c-4a6e-9d3a-0000000000aa";
    const salida = (quantityBase: string) => ({
      ingredientId: id,
      type: "SALIDA_PREPARACION" as const,
      quantityBase,
      reason: "Orden",
      orderLineId: linea,
      createdById: seeded.admin.id,
    });
    await expect(
      recordStockMovements({ inventory }, [salida("-60"), salida("-60")], { requireActive: false }),
    ).rejects.toMatchObject({
      statusCode: 422,
      details: [{ required: "120.000", available: "100.000" }],
    });
    expect(ingredients.allMovements()).toHaveLength(1);
  });
});

describe("IT-S2-01: punto de extensión de alertas (BR-23)", () => {
  it("emite onStockChanged tras el commit con el stock antes y después, y devuelve alertsTriggered", async () => {
    const onStockChanged = vi.fn(async () => ({ alertsTriggered: [{ type: "STOCK_BAJO" }] }));
    const events: InventoryEvents = { onStockChanged };
    const { app, auth } = await admin({ inventoryEvents: events });
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id, "1", "KG");

    const res = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "400",
    }).expect(201);
    expect(onStockChanged).toHaveBeenCalledTimes(1);
    expect(onStockChanged).toHaveBeenCalledWith({
      ingredientId: id,
      stockBefore: "1000",
      stockAfter: "600",
      movementTypes: ["SALIDA_MERMA"],
    });
    expect(res.body.alertsTriggered).toEqual([{ type: "STOCK_BAJO" }]);

    // Un movimiento rechazado por BR-21b no emite nada.
    await mover(app, auth, { ingredientId: id, type: "SALIDA_MERMA", quantity: "9999" }).expect(
      422,
    );
    expect(onStockChanged).toHaveBeenCalledTimes(1);
  });
});

describe("IT-S2-01: robustez de recordStockMovements (refs #11)", () => {
  const linea = "0d1f9d6e-5b1c-4a6e-9d3a-0000000000aa";

  it("BR-21b redondea cada cantidad a 3 decimales ANTES de comparar: dos salidas de -0.0005 no se cuelan", async () => {
    const { app, auth, ingredients, inventory, seeded } = await admin();
    const id = await crearIngrediente(app, auth);
    await mover(app, auth, {
      ingredientId: id,
      type: "AJUSTE",
      quantity: "0.001",
      reason: "Conteo mínimo",
    }).expect(201);
    const ajuste = () => ({
      ingredientId: id,
      type: "AJUSTE" as const,
      quantityBase: "-0.0005",
      reason: "Conteo",
      createdById: seeded.admin.id,
    });
    await expect(
      recordStockMovements({ inventory }, [ajuste(), ajuste()], { requireActive: true }),
    ).rejects.toMatchObject({
      statusCode: 422,
      details: [{ rule: "BR-21b", required: "0.002", available: "0.001" }],
    });
    expect(ingredients.allMovements()).toHaveLength(1);

    // Una sola cabe y se guarda ya redondeada (la BD guarda numeric(12,3)).
    const ok = await recordStockMovements({ inventory }, [ajuste()], { requireActive: true });
    expect(ok.movements[0]?.quantityBase).toBe("-0.001");
    expect(ok.changes[0]).toMatchObject({ before: "0.001", after: "0" });
  });

  it("una solicitud vacía devuelve un resultado vacío sin tocar nada", async () => {
    const { inventory } = await admin();
    await expect(recordStockMovements({ inventory }, [], { requireActive: true })).resolves.toEqual(
      {
        movements: [],
        changes: [],
        alertsTriggered: [],
      },
    );
  });

  it("valida la entrada: signo por tipo, línea de orden y cantidad que redondea a 0 dan 400, no 500", async () => {
    const { app, auth, inventory, seeded } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);
    const entry = (overrides: Record<string, unknown>) => ({
      ingredientId: id,
      type: "SALIDA_PREPARACION" as const,
      quantityBase: "-5",
      reason: "Orden",
      orderLineId: linea,
      createdById: seeded.admin.id,
      ...overrides,
    });
    for (const bad of [
      entry({ quantityBase: "5" }),
      entry({ orderLineId: null }),
      entry({ type: "AJUSTE", quantityBase: "0.0004", reason: "x" }),
      entry({ type: "AJUSTE", reason: " " }),
    ]) {
      await expect(
        recordStockMovements({ inventory }, [bad], { requireActive: false }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        details: [{ rule: "BR-20" }],
      });
    }
  });

  it("un movimiento del lote falla antes de guardar: ninguno se aplica", async () => {
    const { app, auth, ingredients, inventory, seeded } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);
    await expect(
      recordStockMovements(
        { inventory },
        [
          {
            ingredientId: id,
            type: "AJUSTE",
            quantityBase: "-5",
            reason: "ok",
            createdById: seeded.admin.id,
          },
          {
            ingredientId: id,
            type: "SALIDA_MERMA",
            quantityBase: "3",
            reason: "mal",
            createdById: seeded.admin.id,
          },
        ],
        { requireActive: true },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(ingredients.allMovements()).toHaveLength(1);
  });

  it("un listener de alertas que falla tras el commit no rompe la respuesta: 201 y el movimiento queda", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const events: InventoryEvents = {
      onStockChanged: async () => {
        throw new Error("el notificador se cayó");
      },
    };
    const { app, auth, ingredients } = await admin({ inventoryEvents: events });
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);

    const res = await mover(app, auth, {
      ingredientId: id,
      type: "SALIDA_MERMA",
      quantity: "10",
    }).expect(201);
    expect(res.body.alertsTriggered).toEqual([]);
    expect(ingredients.allMovements()).toHaveLength(2);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("el kardex conserva el orden de inserción de las filas de una misma solicitud", async () => {
    const { app, auth, inventory, seeded } = await admin();
    const id = await crearIngrediente(app, auth);
    await comprar(app, auth, id);
    const draft = (q: string) => ({
      ingredientId: id,
      type: "AJUSTE" as const,
      quantityBase: q,
      reason: q,
      createdById: seeded.admin.id,
    });
    await recordStockMovements({ inventory }, [draft("-1"), draft("-2"), draft("-3")], {
      requireActive: true,
    });
    const res = await request(app).get(`/api/v1/inventory/${id}/movements`).set(auth).expect(200);
    expect(res.body.data.map((m: { reason: string }) => m.reason)).toEqual([
      "-3",
      "-2",
      "-1",
      "Compra",
    ]);
    expect(res.body.data[0].balanceAfter).toBe("994.000");
  });
});

describe("UT-INV-02: stockStatus (BR-23)", () => {
  it("con mínimo 0: sin existencias es SIN_STOCK y con existencias es OK", () => {
    expect(stockStatus(toDecimal("0"), toDecimal("0"))).toBe("SIN_STOCK");
    expect(stockStatus(toDecimal("0.001"), toDecimal("0"))).toBe("OK");
  });

  it("BR-23 igual al mínimo es BAJO y por encima es OK", () => {
    expect(stockStatus(toDecimal("10"), toDecimal("10"))).toBe("BAJO");
    expect(stockStatus(toDecimal("10.001"), toDecimal("10"))).toBe("OK");
    expect(stockStatus(toDecimal("5"), toDecimal("10"))).toBe("BAJO");
  });
});
