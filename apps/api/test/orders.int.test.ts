import request from "supertest";
import { describe, expect, it } from "vitest";
import { ordersScenario } from "./helpers/orders";

/**
 * IT-S4-01: órdenes y cocina con repositorios en memoria (docs/TESTS.md).
 * Ciclo de la línea (BR-21a), salida de inventario al pasar a cocina (BR-21,
 * BR-21b), congelado de precio y costo (BR-35) y platos ordenables (BR-36).
 */
describe("IT-S4-01: órdenes y cocina", () => {
  it("BR-21 tomar una orden deja las líneas TOMADA y no mueve inventario", async () => {
    const s = await ordersScenario();
    const res = await s.takeOrder([
      { dishId: s.ropaVieja, portions: 2 },
      { dishId: s.sancocho, portions: 1 },
    ]);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      tableLabel: "Mesa 4",
      status: "ABIERTA",
      invoiceNumber: null,
    });
    expect(res.body.lines).toHaveLength(2);
    expect(res.body.lines[0]).toMatchObject({
      name: "Ropa vieja",
      portions: 2,
      status: "TOMADA",
      unitPrice: null,
      unitCost: null,
      sentToKitchenAt: null,
    });
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(0);

    const detail = await request(s.app).get(`/api/v1/orders/${res.body.number}`).set(s.admin);
    expect(detail.status).toBe(200);
    expect(detail.body.number).toBe(res.body.number);
    const list = await request(s.app).get("/api/v1/orders?status=ABIERTA").set(s.admin);
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 20 });
    const closed = await request(s.app).get("/api/v1/orders?status=CERRADA").set(s.admin);
    expect(closed.body.total).toBe(0);
  });

  it("AC-S4-04 BR-36 un plato inactivo o con costo incompleto no se ordena (422) y uno inexistente da 400", async () => {
    const s = await ordersScenario();
    await request(s.app)
      .patch(`/api/v1/dishes/${s.sancocho}`)
      .set(s.admin)
      .send({ active: false })
      .expect(200);
    const inactive = await s.takeOrder([{ dishId: s.sancocho, portions: 1 }]);
    expect(inactive.status).toBe(422);
    expect(inactive.body.error.code).toBe("BUSINESS_RULE");
    expect(inactive.body.error.details[0]).toMatchObject({
      rule: "BR-36",
      dish: "Sancocho",
      problem: "INACTIVO",
    });

    // Plato con un ingrediente sin compras: costo INCOMPLETO (BR-08).
    const habanero = (
      await request(s.app)
        .post("/api/v1/ingredients")
        .set(s.admin)
        .send({
          name: "Chile habanero",
          category: "Verduras",
          baseUnit: "G",
          defaultPurchaseUnit: "KG",
        })
        .expect(201)
    ).body.id as string;
    const pollo = (
      await request(s.app)
        .post("/api/v1/dishes")
        .set(s.admin)
        .send({ name: "Pollo picante", category: "Fuertes", salePrice: "6.00" })
        .expect(201)
    ).body.id as string;
    await request(s.app)
      .put(`/api/v1/dishes/${pollo}/recipe`)
      .set(s.admin)
      .send({ lines: [{ ingredientId: habanero, quantity: "5", unit: "G" }] })
      .expect(200);
    await request(s.app)
      .patch(`/api/v1/dishes/${pollo}`)
      .set(s.admin)
      .send({ active: true })
      .expect(200);
    const incomplete = await s.takeOrder([
      { dishId: s.ropaVieja, portions: 1 },
      { dishId: pollo, portions: 1 },
    ]);
    expect(incomplete.status).toBe(422);
    expect(incomplete.body.error.details).toEqual([
      expect.objectContaining({
        rule: "BR-36",
        dish: "Pollo picante",
        problem: "COSTO_INCOMPLETO",
        missing: ["Chile habanero"],
      }),
    ]);

    const missing = await s.takeOrder([
      { dishId: "00000000-0000-4000-8000-000000000000", portions: 1 },
    ]);
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0].path).toBe("lines.0.dishId");

    // Nada de esto creó órdenes.
    expect((await request(s.app).get("/api/v1/orders").set(s.admin)).body.total).toBe(0);
  });

  it("valida el cuerpo: mesa, al menos una línea y porciones enteras de 1 a 99", async () => {
    const s = await ordersScenario();
    const cases = [
      { tableLabel: "", lines: [{ dishId: s.ropaVieja, portions: 1 }] },
      { tableLabel: "Mesa 1", lines: [] },
      { tableLabel: "Mesa 1", lines: [{ dishId: s.ropaVieja, portions: 0 }] },
      { tableLabel: "Mesa 1", lines: [{ dishId: s.ropaVieja, portions: 1.5 }] },
      { tableLabel: "Mesa 1", lines: [{ dishId: s.ropaVieja, portions: 100 }] },
    ];
    for (const body of cases) {
      const res = await request(s.app).post("/api/v1/orders").set(s.admin).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("AC-S4-02 AC-S4-03 BR-21 BR-35 pasar a cocina congela precio y costo y crea la SALIDA_PREPARACION por consumo bruto", async () => {
    const s = await ordersScenario();
    const order = (
      await s.takeOrder([
        { dishId: s.ropaVieja, portions: 2 },
        { dishId: s.sancocho, portions: 1 },
      ])
    ).body;
    const [ropa, sancocho] = order.lines;
    const res = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.cocina)
      .send({ lineIds: [ropa.id] });
    expect(res.status).toBe(200);
    expect(res.body.alertsTriggered).toEqual([]);
    const sent = res.body.lines.find((line: { id: string }) => line.id === ropa.id);
    // INVENTARIO no ve el precio de venta (AC-AUTH-04), sí el costo congelado.
    expect(sent).toMatchObject({ status: "EN_COCINA", unitCost: "2.71" });
    expect(sent).not.toHaveProperty("unitPrice");
    expect(sent.sentToKitchenAt).toBe("2026-12-10T18:00:00.000Z");
    expect(res.body.lines.find((line: { id: string }) => line.id === sancocho.id).status).toBe(
      "TOMADA",
    );

    // Consumo bruto: carne 250 / 0.9 × 2 = 555.556 g; cebolla 60 × 2 = 120 g.
    const salidas = s.movementsOf("SALIDA_PREPARACION");
    expect(salidas.map((m) => [m.ingredientId, m.quantityBase, m.orderLineId]).sort()).toEqual(
      [
        [s.carne, "-555.556", ropa.id],
        [s.cebolla, "-120.000", ropa.id],
      ].sort(),
    );
    expect(await s.stockOf(s.carne)).toBe("4444.444");
    expect(await s.stockOf(s.cebolla)).toBe("880.000");

    // Cambiar después el precio del plato o el de un ingrediente no altera lo congelado (BR-35).
    await request(s.app)
      .patch(`/api/v1/dishes/${s.ropaVieja}`)
      .set(s.admin)
      .send({ salePrice: "9.90" })
      .expect(200);
    await request(s.app)
      .post(`/api/v1/ingredients/${s.carne}/purchases`)
      .set(s.admin)
      .send({ purchasedAt: "2026-12-09", quantity: "1", unit: "KG", totalPrice: "20.00" })
      .expect(201);
    const after = await request(s.app).get(`/api/v1/orders/${order.number}`).set(s.admin);
    expect(after.body.lines[0]).toMatchObject({ unitPrice: "7.50", unitCost: "2.71" });
  });

  it("sin lineIds envía todas las TOMADA; volver a enviar una línea en cocina → 422 BR-21a", async () => {
    const s = await ordersScenario();
    const order = (
      await s.takeOrder([
        { dishId: s.ropaVieja, portions: 1 },
        { dishId: s.sancocho, portions: 1 },
      ])
    ).body;
    const res = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.lines.map((line: { status: string }) => line.status)).toEqual([
      "EN_COCINA",
      "EN_COCINA",
    ]);
    expect(res.body.lines[0].unitPrice).toBe("7.50");

    const again = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({});
    expect(again.status).toBe(422);
    expect(again.body.error.details[0].rule).toBe("BR-21a");
    const explicit = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({ lineIds: [order.lines[0].id] });
    expect(explicit.status).toBe(422);
    expect(explicit.body.error.details[0].rule).toBe("BR-21a");
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(3);
  });

  it("AC-S2-08 BR-21b si un ingrediente no alcanza, ninguna línea cambia y no se guarda ningún movimiento", async () => {
    const s = await ordersScenario();
    // Cebolla: 1000 g. 9 ropa vieja (540 g) + 5 sancochos (500 g) = 1040 g > 1000 g.
    const order = (
      await s.takeOrder([
        { dishId: s.ropaVieja, portions: 9 },
        { dishId: s.sancocho, portions: 5 },
      ])
    ).body;
    const res = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([
      expect.objectContaining({
        rule: "BR-21b",
        ingredient: "Cebolla",
        required: "1040.000",
        available: "1000.000",
        unit: "G",
      }),
    ]);
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(0);
    const after = await request(s.app).get(`/api/v1/orders/${order.number}`).set(s.admin);
    expect(after.body.lines.map((line: { status: string }) => line.status)).toEqual([
      "TOMADA",
      "TOMADA",
    ]);
    expect(await s.stockOf(s.cebolla)).toBe("1000.000");
  });

  it("AC-S2-08 BR-21b dos envíos simultáneos que juntos no caben: solo uno pasa", async () => {
    const s = await ordersScenario();
    // Cada orden: 6 sancochos = 600 g de cebolla; hay 1000 g.
    const a = (await s.takeOrder([{ dishId: s.sancocho, portions: 6 }], "Mesa 1")).body;
    const b = (await s.takeOrder([{ dishId: s.sancocho, portions: 6 }], "Mesa 2")).body;
    const responses = await Promise.all(
      [a, b].map((order) =>
        request(s.app).post(`/api/v1/orders/${order.number}/send-to-kitchen`).set(s.admin).send({}),
      ),
    );
    expect(responses.map((res) => res.status).sort()).toEqual([200, 422]);
    expect(await s.stockOf(s.cebolla)).toBe("400.000");
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(1);
  });

  it("BR-36 se vuelve a exigir al pasar a cocina", async () => {
    const s = await ordersScenario();
    const order = (await s.takeOrder([{ dishId: s.sancocho, portions: 1 }])).body;
    await request(s.app)
      .patch(`/api/v1/dishes/${s.sancocho}`)
      .set(s.admin)
      .send({ active: false })
      .expect(200);
    const res = await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error.details[0]).toMatchObject({ rule: "BR-36", problem: "INACTIVO" });
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(0);
  });

  it("AC-S4-09 BR-21a cancelar una TOMADA no mueve inventario; cancelar una EN_COCINA → 422", async () => {
    const s = await ordersScenario();
    const order = (
      await s.takeOrder([
        { dishId: s.ropaVieja, portions: 1 },
        { dishId: s.sancocho, portions: 1 },
      ])
    ).body;
    const [ropa, sancocho] = order.lines;
    const canceled = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${sancocho.id}/cancel`)
      .set(s.admin);
    expect(canceled.status).toBe(200);
    expect(canceled.body.lines[1].status).toBe("CANCELADA");
    expect(canceled.body.status).toBe("ABIERTA");
    expect(s.movementsOf("SALIDA_PREPARACION")).toHaveLength(0);

    await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({})
      .expect(200);
    const invalid = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${ropa.id}/cancel`)
      .set(s.admin);
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.details[0].rule).toBe("BR-21a");
    expect(invalid.body.error.message).toMatch(/pérdida/);
    // Cancelar una ya cancelada tampoco.
    const twice = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${sancocho.id}/cancel`)
      .set(s.admin);
    expect(twice.status).toBe(422);
  });

  it("AC-S4-09 BR-21a marcar pérdida exige EN_COCINA y motivo, y no devuelve inventario", async () => {
    const s = await ordersScenario();
    const order = (await s.takeOrder([{ dishId: s.ropaVieja, portions: 1 }])).body;
    const line = order.lines[0];
    const fromTaken = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({ reason: "CLIENTE_SE_FUE" });
    expect(fromTaken.status).toBe(422);
    expect(fromTaken.body.error.details[0].rule).toBe("BR-21a");

    await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.cocina)
      .send({})
      .expect(200);
    const stock = await s.stockOf(s.carne);

    const noReason = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({});
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details[0].path).toBe("reason");
    const reserved = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({ reason: "FACTURA_ANULADA" });
    expect(reserved.status).toBe(400);
    const otherWithoutNote = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({ reason: "OTRO" });
    expect(otherWithoutNote.status).toBe(400);

    const lost = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({ reason: "NO_PAGO", note: "Se fue sin pagar" });
    expect(lost.status).toBe(200);
    expect(lost.body.lines[0]).toMatchObject({
      status: "PERDIDA",
      lossReason: "NO_PAGO",
      lossNote: "Se fue sin pagar",
    });
    // Única línea en estado final: la orden se cierra.
    expect(lost.body.status).toBe("CERRADA");
    expect(lost.body.closedAt).not.toBeNull();
    expect(await s.stockOf(s.carne)).toBe(stock);

    const again = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${line.id}/loss`)
      .set(s.cocina)
      .send({ reason: "NO_PAGO" });
    expect(again.status).toBe(422);
  });

  it("agregar líneas a una orden abierta sí; a una cerrada → 409", async () => {
    const s = await ordersScenario();
    const order = (await s.takeOrder([{ dishId: s.sancocho, portions: 1 }])).body;
    const added = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines`)
      .set(s.admin)
      .send({ lines: [{ dishId: s.ropaVieja, portions: 2 }] });
    expect(added.status).toBe(201);
    expect(added.body.lines.map((line: { name: string }) => line.name)).toEqual([
      "Sancocho",
      "Ropa vieja",
    ]);
    for (const line of added.body.lines) {
      await request(s.app)
        .post(`/api/v1/orders/${order.number}/lines/${line.id}/cancel`)
        .set(s.admin)
        .expect(200);
    }
    const closed = await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines`)
      .set(s.admin)
      .send({ lines: [{ dishId: s.ropaVieja, portions: 1 }] });
    expect(closed.status).toBe(409);
  });

  it("orden o línea inexistente → 404", async () => {
    const s = await ordersScenario();
    const order = (await s.takeOrder([{ dishId: s.sancocho, portions: 1 }])).body;
    const missingLine = "00000000-0000-4000-8000-000000000000";
    await request(s.app).get("/api/v1/orders/99999").set(s.admin).expect(404);
    await request(s.app)
      .post("/api/v1/orders/99999/send-to-kitchen")
      .set(s.admin)
      .send({})
      .expect(404);
    await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({ lineIds: [missingLine] })
      .expect(404);
    await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${missingLine}/cancel`)
      .set(s.admin)
      .expect(404);
    await request(s.app)
      .post("/api/v1/orders/99999/lines")
      .set(s.admin)
      .send({ lines: [{ dishId: s.sancocho, portions: 1 }] })
      .expect(404);
    await request(s.app).get("/api/v1/orders/abc").set(s.admin).expect(400);
  });

  it("BR-42 INVENTARIO ve la cocina pero no toma ni cancela órdenes", async () => {
    const s = await ordersScenario();
    const order = (await s.takeOrder([{ dishId: s.sancocho, portions: 1 }])).body;
    await request(s.app).get("/api/v1/orders").set(s.cocina).expect(200);
    await request(s.app)
      .post("/api/v1/orders")
      .set(s.cocina)
      .send({ tableLabel: "Mesa 9", lines: [{ dishId: s.sancocho, portions: 1 }] })
      .expect(403);
    await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${order.lines[0].id}/cancel`)
      .set(s.cocina)
      .expect(403);
  });
});
