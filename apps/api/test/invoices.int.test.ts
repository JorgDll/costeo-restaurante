import request from "supertest";
import { describe, expect, it } from "vitest";
import { ordersScenario } from "./helpers/orders";

type Scenario = Awaited<ReturnType<typeof ordersScenario>>;

/** Orden con 2 ropa vieja y 1 sancocho, ya en cocina (ejemplo de docs/API.md). */
async function orderInKitchen(s: Scenario) {
  const order = (
    await s.takeOrder([
      { dishId: s.ropaVieja, portions: 2 },
      { dishId: s.sancocho, portions: 1 },
    ])
  ).body;
  await request(s.app)
    .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
    .set(s.admin)
    .send({})
    .expect(200);
  return order as { number: number; lines: { id: string }[] };
}

/**
 * IT-S4-02: facturación simulada (BR-34, BR-35, BR-37) y reporte de pérdidas
 * (BR-38b) con repositorios en memoria.
 */
describe("IT-S4-02: facturas y pérdidas", () => {
  it("AC-S4-01 BR-34 sin alcohol la factura está exenta y copia los valores congelados sin mover inventario", async () => {
    const s = await ordersScenario();
    const order = await orderInKitchen(s);
    const movements = s.ingredients.allMovements().length;

    const res = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      orderNumber: order.number,
      tableLabel: "Mesa 4",
      status: "EMITIDA",
      subtotal: "20.00",
      taxRatePct: "0.00",
      taxExempt: true,
      taxAmount: "0.00",
      total: "20.00",
      legend: "Documento simulado, sin valor fiscal",
      voidReason: null,
    });
    expect(res.body.lines).toEqual([
      expect.objectContaining({
        name: "Ropa vieja",
        portions: 2,
        unitPrice: "7.50",
        unitCost: "2.71",
        lineSubtotal: "15.00",
      }),
      expect.objectContaining({
        name: "Sancocho",
        portions: 1,
        unitPrice: "5.00",
        unitCost: "0.12",
        lineSubtotal: "5.00",
      }),
    ]);
    // AC-S4-03: facturar no crea movimientos (BR-21).
    expect(s.ingredients.allMovements()).toHaveLength(movements);

    const after = await request(s.app).get(`/api/v1/orders/${order.number}`).set(s.admin);
    expect(after.body).toMatchObject({ status: "CERRADA", invoiceNumber: res.body.number });
    expect(after.body.lines.map((line: { status: string }) => line.status)).toEqual([
      "FACTURADA",
      "FACTURADA",
    ]);
    // La línea de factura guarda el costo exacto congelado (numeric(14,6)).
    expect(s.orders.allInvoices()[0]?.lines[0]).toMatchObject({
      unitCost: "2.710889",
      lineCost: "5.421778",
    });
  });

  it("AC-S4-01 BR-34 con alcohol aplica la tasa configurada (7 % por defecto) y la guarda", async () => {
    const s = await ordersScenario();
    await request(s.app)
      .put("/api/v1/settings")
      .set(s.admin)
      .send({ sellsAlcohol: true })
      .expect(200);
    const order = await orderInKitchen(s);
    const res = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(res.body).toMatchObject({
      subtotal: "20.00",
      taxRatePct: "7.00",
      taxExempt: false,
      taxAmount: "1.40",
      total: "21.40",
    });
    // Cambiar la tasa después no altera la factura emitida.
    await request(s.app)
      .put("/api/v1/settings")
      .set(s.admin)
      .send({ taxRatePct: "10.00" })
      .expect(200);
    const again = await request(s.app).get(`/api/v1/invoices/${res.body.number}`).set(s.admin);
    expect(again.body).toMatchObject({ taxRatePct: "7.00", total: "21.40" });
  });

  it("AC-S4-02 BR-35 cambiar el precio después de pasar a cocina no altera la factura", async () => {
    const s = await ordersScenario();
    const order = await orderInKitchen(s);
    await request(s.app)
      .patch(`/api/v1/dishes/${s.ropaVieja}`)
      .set(s.admin)
      .send({ salePrice: "12.00" })
      .expect(200);
    const res = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(res.body.lines[0]).toMatchObject({ unitPrice: "7.50", lineSubtotal: "15.00" });
    expect(res.body.subtotal).toBe("20.00");
  });

  it("BR-36 BR-35 un plato desactivado después de pasar a cocina sí se factura con sus valores congelados", async () => {
    const s = await ordersScenario();
    const order = await orderInKitchen(s);
    await request(s.app)
      .patch(`/api/v1/dishes/${s.ropaVieja}`)
      .set(s.admin)
      .send({ active: false })
      .expect(200);

    const res = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(res.status).toBe(201);
    expect(res.body.lines[0]).toMatchObject({
      name: "Ropa vieja",
      unitPrice: "7.50",
      lineSubtotal: "15.00",
    });
    expect(res.body.subtotal).toBe("20.00");
  });

  it("BR-34 no se factura con líneas tomadas pendientes ni sin líneas en cocina; las canceladas no se cobran", async () => {
    const s = await ordersScenario();
    const order = (
      await s.takeOrder([
        { dishId: s.ropaVieja, portions: 1 },
        { dishId: s.sancocho, portions: 1 },
      ])
    ).body;
    const none = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(none.status).toBe(422);
    expect(none.body.error.details[0].rule).toBe("BR-34");

    await request(s.app)
      .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
      .set(s.admin)
      .send({ lineIds: [order.lines[0].id] })
      .expect(200);
    const pending = await request(s.app)
      .post(`/api/v1/orders/${order.number}/invoice`)
      .set(s.admin);
    expect(pending.status).toBe(422);
    expect(pending.body.error.message).toMatch(/tomadas/);

    await request(s.app)
      .post(`/api/v1/orders/${order.number}/lines/${order.lines[1].id}/cancel`)
      .set(s.admin)
      .expect(200);
    const ok = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(ok.status).toBe(201);
    expect(ok.body.lines).toHaveLength(1);
    expect(ok.body.total).toBe("7.50");

    // Una orden ya facturada (cerrada) no se vuelve a facturar.
    const twice = await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin);
    expect(twice.status).toBe(422);
    await request(s.app).post("/api/v1/orders/99999/invoice").set(s.admin).expect(404);
  });

  it("AC-S4-05 BR-37 anular no mueve inventario, pasa las líneas a PERDIDA (FACTURA_ANULADA) y no se anula dos veces", async () => {
    const s = await ordersScenario();
    const order = await orderInKitchen(s);
    const invoice = (
      await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin)
    ).body;
    const movements = s.ingredients.allMovements().length;

    const missingReason = await request(s.app)
      .post(`/api/v1/invoices/${invoice.number}/void`)
      .set(s.admin)
      .send({ reason: "  " });
    expect(missingReason.status).toBe(400);

    const voided = await request(s.app)
      .post(`/api/v1/invoices/${invoice.number}/void`)
      .set(s.admin)
      .send({ reason: "Error de mesa" });
    expect(voided.status).toBe(200);
    expect(voided.body).toMatchObject({ status: "ANULADA", voidReason: "Error de mesa" });
    expect(voided.body.voidedAt).not.toBeNull();
    expect(s.ingredients.allMovements()).toHaveLength(movements);

    const after = await request(s.app).get(`/api/v1/orders/${order.number}`).set(s.admin);
    expect(after.body.invoiceNumber).toBeNull();
    expect(after.body.lines).toEqual([
      expect.objectContaining({
        status: "PERDIDA",
        lossReason: "FACTURA_ANULADA",
        lossNote: "Error de mesa",
      }),
      expect.objectContaining({ status: "PERDIDA", lossReason: "FACTURA_ANULADA" }),
    ]);

    const twice = await request(s.app)
      .post(`/api/v1/invoices/${invoice.number}/void`)
      .set(s.admin)
      .send({ reason: "Otra vez" });
    expect(twice.status).toBe(422);
    expect(twice.body.error.details[0].rule).toBe("BR-37");
    await request(s.app)
      .post("/api/v1/invoices/99999/void")
      .set(s.admin)
      .send({ reason: "x" })
      .expect(404);

    // Excluida de las ventas: el filtro EMITIDA ya no la lista (BR-37, BR-38).
    const emitted = await request(s.app).get("/api/v1/invoices?status=EMITIDA").set(s.admin);
    expect(emitted.body.total).toBe(0);
    const voidedList = await request(s.app).get("/api/v1/invoices?status=ANULADA").set(s.admin);
    expect(voidedList.body.data[0]).toMatchObject({ number: invoice.number, status: "ANULADA" });
    expect(voidedList.body.data[0]).not.toHaveProperty("lines");
  });

  it("GET /invoices filtra por días de Panamá y GET /invoices/:number da 404 si no existe", async () => {
    const s = await ordersScenario();
    // 2026-12-10T18:00Z es el 10 de diciembre en Panamá; 2026-12-11T03:00Z también (22:00 del 10).
    const first = await orderInKitchen(s);
    await request(s.app).post(`/api/v1/orders/${first.number}/invoice`).set(s.admin).expect(201);
    s.setNow(new Date("2026-12-11T03:00:00.000Z"));
    const second = await orderInKitchen(s);
    await request(s.app).post(`/api/v1/orders/${second.number}/invoice`).set(s.admin).expect(201);
    s.setNow(new Date("2026-12-11T06:00:00.000Z"));
    const third = await orderInKitchen(s);
    await request(s.app).post(`/api/v1/orders/${third.number}/invoice`).set(s.admin).expect(201);

    const day10 = await request(s.app)
      .get("/api/v1/invoices?from=2026-12-10&to=2026-12-10")
      .set(s.admin);
    expect(day10.body.total).toBe(2);
    const day11 = await request(s.app).get("/api/v1/invoices?from=2026-12-11").set(s.admin);
    expect(day11.body.total).toBe(1);
    const all = await request(s.app).get("/api/v1/invoices?to=2026-12-31&pageSize=2").set(s.admin);
    expect(all.body).toMatchObject({ total: 3, pageSize: 2 });
    expect(all.body.data).toHaveLength(2);
    await request(s.app)
      .get("/api/v1/invoices?from=2026-12-11&to=2026-12-10")
      .set(s.admin)
      .expect(400);
    await request(s.app).get("/api/v1/invoices/99999").set(s.admin).expect(404);
  });

  it("AC-S4-10 BR-38b el reporte de pérdidas suma porciones × costo congelado por motivo y plato", async () => {
    const s = await ordersScenario();
    // Pérdida manual: 2 ropa vieja que el cliente no pagó.
    const lost = (await s.takeOrder([{ dishId: s.ropaVieja, portions: 2 }])).body;
    await request(s.app)
      .post(`/api/v1/orders/${lost.number}/send-to-kitchen`)
      .set(s.admin)
      .send({})
      .expect(200);
    await request(s.app)
      .post(`/api/v1/orders/${lost.number}/lines/${lost.lines[0].id}/loss`)
      .set(s.admin)
      .send({ reason: "NO_PAGO" })
      .expect(200);
    // Factura anulada: 2 ropa vieja + 1 sancocho.
    const order = await orderInKitchen(s);
    const invoice = (
      await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.admin)
    ).body;
    await request(s.app)
      .post(`/api/v1/invoices/${invoice.number}/void`)
      .set(s.admin)
      .send({ reason: "Prueba" })
      .expect(200);
    // Una cancelada (sin costo) y una facturada no son pérdidas.
    const fine = await orderInKitchen(s);
    await request(s.app).post(`/api/v1/orders/${fine.number}/invoice`).set(s.admin).expect(201);

    const res = await request(s.app)
      .get("/api/v1/reports/losses?from=2026-12-01&to=2026-12-31")
      .set(s.admin);
    expect(res.status).toBe(200);
    // Ropa vieja: 4 × 2.710889 = 10.843556; sancocho: 1 × 0.12. Total 10.963556 → 10.96.
    expect(res.body).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-31",
      portions: 5,
      total: "10.96",
    });
    expect(res.body.byReason).toEqual([
      { reason: "FACTURA_ANULADA", portions: 3, cost: "5.54" },
      { reason: "NO_PAGO", portions: 2, cost: "5.42" },
    ]);
    expect(res.body.byDish).toEqual([
      { dishId: s.ropaVieja, name: "Ropa vieja", portions: 4, cost: "10.84" },
      { dishId: s.sancocho, name: "Sancocho", portions: 1, cost: "0.12" },
    ]);

    const otherMonth = await request(s.app)
      .get("/api/v1/reports/losses?from=2026-11-01&to=2026-11-30")
      .set(s.admin);
    expect(otherMonth.body).toMatchObject({ portions: 0, total: "0.00", byReason: [], byDish: [] });
    await request(s.app).get("/api/v1/reports/losses?from=2026-12-01").set(s.admin).expect(400);
    await request(s.app)
      .get("/api/v1/reports/losses?from=2026-12-01&to=2026-12-31")
      .set(s.cocina)
      .expect(403);
  });

  it("BR-42 solo ADMIN factura y anula", async () => {
    const s = await ordersScenario();
    const order = await orderInKitchen(s);
    await request(s.app).post(`/api/v1/orders/${order.number}/invoice`).set(s.cocina).expect(403);
    await request(s.app).get("/api/v1/invoices").set(s.cocina).expect(403);
  });
});
