import type { Express } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushAlertEmails } from "../src/modules/alerts/service";
import {
  type Auth,
  crearIngredienteConPrecio,
  crearPlatoActivo,
  ponerReceta,
} from "./helpers/dishes";
import { buildTestApp } from "./helpers/memory";
import type { createRecordingNotifier } from "./helpers/memory-alerts";

/**
 * IT-S2-02: alertas de margen y de stock (BR-22 a BR-25, AC-S2-03 a 07).
 * El correo se prueba con un notificador de pruebas: no sale nada a la red.
 */

/** Para limpiar lo que dejan las altas de ingredientes de preparación (stock 0 → alerta + correo). */
const registro = new WeakMap<Express, { limpiar: () => Promise<void> }>();

/**
 * Las altas de preparación dejan alertas y correos (un ingrediente nuevo nace con stock 0, BR-23).
 * Se esperan y se borran para que cada prueba mida solo lo que hace.
 */
async function asentar(app: Express) {
  await registro.get(app)?.limpiar();
}

async function contexto() {
  const ctx = await buildTestApp();
  registro.set(ctx.app, {
    limpiar: async () => {
      await flushAlertEmails();
      ctx.alerts.clear();
      (ctx.alertNotifier as RecordingNotifier).reset();
    },
  });
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const inventario: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
  return { ...ctx, admin, inventario, rrhh, notifier: ctx.alertNotifier as RecordingNotifier };
}

type RecordingNotifier = ReturnType<typeof createRecordingNotifier>;

/** Ingrediente con mínimo de stock; la compra de 5 kg deja 5000 g. */
async function ingredienteConMinimo(app: Express, auth: Auth, minStock: string, name = "Camarón") {
  const created = await request(app)
    .post("/api/v1/ingredients")
    .set(auth)
    .send({ name, category: "Mariscos", baseUnit: "G", defaultPurchaseUnit: "KG", minStock })
    .expect(201);
  const id = created.body.id as string;
  await request(app)
    .post(`/api/v1/ingredients/${id}/purchases`)
    .set(auth)
    .send({ purchasedAt: "2026-12-08", quantity: "5", unit: "KG", totalPrice: "50.00" })
    .expect(201);
  await asentar(app);
  return id;
}

function merma(app: Express, auth: Auth, ingredientId: string, quantity: string) {
  return request(app)
    .post("/api/v1/inventory/movements")
    .set(auth)
    .send({ ingredientId, type: "SALIDA_MERMA", quantity });
}

function ajuste(app: Express, auth: Auth, ingredientId: string, quantity: string) {
  return request(app)
    .post("/api/v1/inventory/movements")
    .set(auth)
    .send({ ingredientId, type: "AJUSTE", quantity, reason: "Conteo físico" });
}

const listar = (app: Express, auth: Auth, query = "") =>
  request(app).get(`/api/v1/alerts${query}`).set(auth);
const contar = (app: Express, auth: Auth) => request(app).get("/api/v1/alerts/count").set(auth);

afterEach(() => vi.restoreAllMocks());

describe("IT-S2-02: alerta de stock (AC-S2-03, BR-23)", () => {
  it("BR-23 se activa con stock igual al mínimo, la respuesta la informa y llega un correo", async () => {
    const { app, admin, notifier } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");

    const res = await merma(app, admin, id, "4500").expect(201);

    expect(res.body.alertsTriggered).toEqual([
      expect.objectContaining({
        type: "STOCK_BAJO",
        status: "ACTIVA",
        ingredientId: id,
        // El correo sale en segundo plano: al responder está pendiente.
        emailSent: false,
      }),
    ]);
    await flushAlertEmails();
    const lista = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(lista.body.total).toBe(1);
    expect(lista.body.data[0]).toMatchObject({
      type: "STOCK_BAJO",
      ingredientId: id,
      dishId: null,
      targetName: "Camarón",
      observedValue: "500.000",
      threshold: "500.000",
      emailSent: true,
      resolvedAt: null,
    });
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
    await flushAlertEmails();
    expect(notifier.sent[0]?.to).toBe("admin@demo.local");
  });

  it("BR-23 con stock por encima del mínimo no hay alerta ni correo", async () => {
    const { app, admin, notifier } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");

    const res = await merma(app, admin, id, "4499").expect(201);

    expect(res.body.alertsTriggered).toEqual([]);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
    await flushAlertEmails();
    expect(notifier.attempts).toBe(0);
  });

  it("BR-23 se resuelve sola cuando el stock supera el mínimo y queda en el historial", async () => {
    const { app, admin } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, id, "4600").expect(201);

    // Igual al mínimo todavía no la resuelve.
    await ajuste(app, admin, id, "100").expect(201);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });

    await ajuste(app, admin, id, "1").expect(201);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
    const historial = await listar(app, admin, "?status=RESUELTA").expect(200);
    expect(historial.body.data).toHaveLength(1);
    expect(historial.body.data[0].resolvedAt).not.toBeNull();
  });

  it("BR-24 no se duplica mientras siga activa y no se vuelve a enviar correo", async () => {
    const { app, admin, notifier, alerts } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, id, "4600").expect(201);

    const otra = await merma(app, admin, id, "100").expect(201);
    expect(otra.body.alertsTriggered).toEqual([]);

    expect(alerts.all()).toHaveLength(1);
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
    // El valor observado de la alerta activa se mantiene al día.
    const lista = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(lista.body.data[0].observedValue).toBe("300.000");
  });

  it("BR-24 tras resolverse, un nuevo descenso crea otra alerta y deja la anterior en el historial", async () => {
    const { app, admin, notifier } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, id, "4600").expect(201);
    await ajuste(app, admin, id, "2000").expect(201);
    await merma(app, admin, id, "2000").expect(201);

    expect((await listar(app, admin)).body.total).toBe(2);
    expect((await listar(app, admin, "?status=ACTIVA")).body.total).toBe(1);
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(2);
  });

  it("BR-24 dos solicitudes simultáneas crean una sola alerta y un solo correo", async () => {
    const { app, admin, notifier, alerts } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");

    const [a, b] = await Promise.all([merma(app, admin, id, "4600"), merma(app, admin, id, "100")]);

    expect([a.status, b.status]).toEqual([201, 201]);
    expect(alerts.all().filter((alert) => alert.status === "ACTIVA")).toHaveLength(1);
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
  });

  it("BR-23 un ingrediente nuevo se evalúa al crearlo: con stock 0 y mínimo 50 nace con su alerta", async () => {
    const { app, admin, notifier } = await contexto();
    const created = await request(app)
      .post("/api/v1/ingredients")
      .set(admin)
      .send({
        name: "Azafrán",
        category: "Especias",
        baseUnit: "G",
        defaultPurchaseUnit: "G",
        minStock: "50",
      })
      .expect(201);
    expect(created.body.alertsTriggered).toEqual([
      expect.objectContaining({ type: "STOCK_BAJO", ingredientId: created.body.id }),
    ]);

    // Una compra que sigue bajo el mínimo no repite la alerta ni el correo.
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(admin)
      .send({ purchasedAt: "2026-12-08", quantity: "10", unit: "G", totalPrice: "20.00" })
      .expect(201);
    expect(res.body.alertsTriggered).toEqual([]);
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });
  });

  it("BR-22 un plato nuevo nace inactivo y sin receta: no genera alerta de margen", async () => {
    const { app, admin } = await contexto();
    await request(app)
      .post("/api/v1/dishes")
      .set(admin)
      .send({ name: "Sopa", category: "Entradas", salePrice: "5.00" })
      .expect(201);
    expect((await listar(app, admin, "?type=MARGEN_BAJO")).body.total).toBe(0);
  });

  it("BR-23 subir el stock mínimo por encima del stock activa la alerta y bajarlo la resuelve", async () => {
    const { app, admin } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");

    const sube = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(admin)
      .send({ minStock: "6000" })
      .expect(200);
    expect(sube.body.alertsTriggered).toEqual([
      expect.objectContaining({ type: "STOCK_BAJO", ingredientId: id }),
    ]);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });

    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(admin)
      .send({ minStock: "100" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
  });

  it("BR-21b un movimiento rechazado no crea alertas", async () => {
    const { app, admin, alerts } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, id, "9000").expect(422);
    expect(alerts.all()).toHaveLength(0);
  });
});

describe("IT-S2-02: alerta de margen (AC-S2-04, BR-22)", () => {
  /** Carne a $0.0095/g, bistec con 250 g a $7.50: costo $2.375, margen 68.3 %. */
  async function bistec(ctx: Awaited<ReturnType<typeof contexto>>) {
    const carne = await crearIngredienteConPrecio(ctx.app, ctx.admin, "Carne de res");
    const plato = await crearPlatoActivo(ctx.app, ctx.admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    await asentar(ctx.app);
    return { carne, plato };
  }
  const comprarCarne = (app: Express, auth: Auth, id: string, totalPrice: string, day: string) =>
    request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: day, quantity: "5", unit: "KG", totalPrice });

  it("BR-22 un plato sano no genera alerta", async () => {
    const ctx = await contexto();
    await bistec(ctx);
    expect((await contar(ctx.app, ctx.admin)).body).toEqual({ active: 0 });
    await flushAlertEmails();
    expect(ctx.notifier.attempts).toBe(0);
  });

  it("BR-22 una compra que sube el precio activa la alerta y se resuelve con una compra más barata", async () => {
    const ctx = await contexto();
    const { app, admin, notifier } = ctx;
    const { carne, plato } = await bistec(ctx);

    // $200 por 5 kg → $0.04/g → costo $10.00 > precio $7.50: margen negativo.
    const sube = await comprarCarne(app, admin, carne, "200.00", "2026-12-09").expect(201);
    expect(sube.body.alertsTriggered).toEqual([
      expect.objectContaining({ type: "MARGEN_BAJO", dishId: plato, status: "ACTIVA" }),
    ]);
    const lista = await listar(app, admin, "?type=MARGEN_BAJO&status=ACTIVA").expect(200);
    expect(lista.body.data[0]).toMatchObject({
      dishId: plato,
      ingredientId: null,
      targetName: "Bistec",
      observedValue: "-33.3",
      threshold: "30.0",
    });
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
    await flushAlertEmails();
    expect(notifier.sent[0]?.alerts[0]?.type).toBe("MARGEN_BAJO");

    // Otra compra cara no duplica ni vuelve a escribir.
    await comprarCarne(app, admin, carne, "210.00", "2026-12-10").expect(201);
    expect((await listar(app, admin, "?status=ACTIVA")).body.total).toBe(1);
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);

    // Una compra posterior más barata devuelve el margen y la resuelve sola.
    await comprarCarne(app, admin, carne, "47.50", "2026-12-11").expect(201);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
    expect((await listar(app, admin, "?status=RESUELTA")).body.total).toBe(1);
  });

  it("BR-22 el margen igual al mínimo no activa la alerta (solo por debajo)", async () => {
    const ctx = await contexto();
    const { app, admin } = ctx;
    const { plato } = await bistec(ctx);
    // Costo $2.375; precio $3.392857… no es exacto: con $3.39 el margen es 29.9 %.
    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "3.39" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });
    // Con $3.40 el margen es 30.1 %: se resuelve.
    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "3.40" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
  });

  it("BR-22 cambiar el precio de venta o la receta del plato reevalúa su alerta", async () => {
    const ctx = await contexto();
    const { app, admin } = ctx;
    const { carne, plato } = await bistec(ctx);

    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "3.00" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });

    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "7.50" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });

    // Una receta con mucha más carne baja el margen.
    await ponerReceta(app, admin, plato, [{ ingredientId: carne, quantity: "700" }]).expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });
    await ponerReceta(app, admin, plato, [{ ingredientId: carne, quantity: "100" }]).expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
  });

  it("BR-22 desactivar el plato resuelve su alerta", async () => {
    const ctx = await contexto();
    const { app, admin } = ctx;
    const { plato } = await bistec(ctx);
    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "3.00" })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });

    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
  });

  it("BR-18 subir el margen mínimo activa alertas y bajarlo las resuelve", async () => {
    const ctx = await contexto();
    const { app, admin } = ctx;
    await bistec(ctx);

    await request(app).put("/api/v1/settings").set(admin).send({ minMarginPct: "90" }).expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 1 });

    await request(app).put("/api/v1/settings").set(admin).send({ minMarginPct: "20" }).expect(200);
    expect((await contar(app, admin)).body).toEqual({ active: 0 });
  });

  it("BR-08 un plato sin costo completo no genera alerta de margen", async () => {
    const ctx = await contexto();
    const { app, admin } = ctx;
    const sinPrecio = await crearIngredienteConPrecio(app, admin, "Sin precio", { purchase: null });
    await crearPlatoActivo(app, admin, "Misterio", [{ ingredientId: sinPrecio, quantity: "100" }]);
    expect((await listar(app, admin, "?type=MARGEN_BAJO")).body.total).toBe(0);
  });
});

describe("IT-S2-02: correo y SMTP caído (AC-S2-06, BR-25)", () => {
  it("BR-25 si el SMTP falla la operación responde éxito y la alerta queda con emailSent false", async () => {
    const { app, admin, notifier } = await contexto();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await ingredienteConMinimo(app, admin, "500");
    notifier.failWith = Object.assign(new Error("connect ECONNREFUSED secreto@smtp"), {
      code: "ECONNREFUSED",
    });

    const res = await merma(app, admin, id, "4600").expect(201);

    expect(res.body.alertsTriggered).toEqual([
      expect.objectContaining({ type: "STOCK_BAJO", emailSent: false }),
    ]);
    await flushAlertEmails();
    expect(notifier.attempts).toBe(1);
    const lista = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(lista.body.data[0].emailSent).toBe(false);
    // El fallo se registra sin el mensaje del error (BR-44).
    expect(error).toHaveBeenCalled();
    expect(JSON.stringify(error.mock.calls)).not.toContain("secreto@smtp");
  });

  it("BR-25 el correo se intenta una sola vez: otro movimiento no reintenta", async () => {
    const { app, admin, notifier } = await contexto();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await ingredienteConMinimo(app, admin, "500");
    notifier.failWith = new Error("SMTP caído");
    await merma(app, admin, id, "4600").expect(201);
    await merma(app, admin, id, "10").expect(201);
    await flushAlertEmails();
    expect(notifier.attempts).toBe(1);
  });

  it("BR-25 un SMTP lento no retrasa la respuesta: el correo sale en segundo plano", async () => {
    const { app, admin, notifier } = await contexto();
    const id = await ingredienteConMinimo(app, admin, "500");
    let liberar: () => void = () => undefined;
    const lento = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    const enviar = notifier.send.bind(notifier);
    notifier.send = async (mail) => {
      await lento;
      await enviar(mail);
    };

    const res = await merma(app, admin, id, "4600").expect(201);

    // La respuesta ya salió y el correo sigue pendiente.
    expect(res.body.alertsTriggered).toEqual([
      expect.objectContaining({ type: "STOCK_BAJO", emailSent: false }),
    ]);
    expect(notifier.sent).toHaveLength(0);
    liberar();
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
    const lista = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(lista.body.data[0].emailSent).toBe(true);
  });

  it("BR-25 una evaluación masiva con varias alertas manda un solo correo resumen", async () => {
    const ctx = await contexto();
    const { app, admin, notifier } = ctx;
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    for (const nombre of ["Bistec", "Guiso", "Estofado"]) {
      await crearPlatoActivo(app, admin, nombre, [{ ingredientId: carne, quantity: "250" }]);
    }
    await asentar(app);

    await request(app).put("/api/v1/settings").set(admin).send({ minMarginPct: "90" }).expect(200);
    await flushAlertEmails();

    expect((await contar(app, admin)).body).toEqual({ active: 3 });
    expect(notifier.sent).toHaveLength(1);
    expect(notifier.sent[0]?.alerts).toHaveLength(3);
    const lista = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(lista.body.data.every((alert: { emailSent: boolean }) => alert.emailSent)).toBe(true);
  });

  it("BR-25 si el correo sale pero no se puede registrar emailSent, no cuenta como fallo de envío", async () => {
    const { app, admin, alerts } = await contexto();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await ingredienteConMinimo(app, admin, "500");
    vi.spyOn(alerts, "markEmailSent").mockRejectedValue(new Error("BD caída"));
    await merma(app, admin, id, "4600").expect(201);
    await flushAlertEmails();
    expect(JSON.stringify(error.mock.calls)).toContain("pero no se pudo registrar");
    expect(JSON.stringify(error.mock.calls)).not.toContain("no se pudo enviar el correo");
  });

  it("BR-25 el correo va al destino configurado en la configuración", async () => {
    const { app, admin, notifier } = await contexto();
    await request(app)
      .put("/api/v1/settings")
      .set(admin)
      .send({ alertEmailTo: "dueno@demo.local" })
      .expect(200);
    const id = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, id, "4600").expect(201);
    await flushAlertEmails();
    expect(notifier.sent[0]?.to).toBe("dueno@demo.local");
  });

  it("BR-25 un fallo al evaluar no rompe la compra ya confirmada", async () => {
    const { app, admin, alerts } = await contexto();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(alerts, "findActive").mockRejectedValue(new Error("BD caída"));
    const id = await ingredienteConMinimo(app, admin, "500");
    const res = await merma(app, admin, id, "4600").expect(201);
    expect(res.body.alertsTriggered).toEqual([]);
  });
});

describe("IT-S2-02: visibilidad por rol y contador (AC-S2-07, BR-42)", () => {
  async function conAmbasAlertas() {
    const ctx = await contexto();
    const { app, admin } = ctx;
    const stock = await ingredienteConMinimo(app, admin, "500");
    await merma(app, admin, stock, "4600").expect(201);
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    const plato = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    await request(app)
      .patch(`/api/v1/dishes/${plato}`)
      .set(admin)
      .send({ salePrice: "3.00" })
      .expect(200);
    return { ...ctx, stock, plato };
  }

  it("AC-S2-07 el contador coincide con las activas visibles de cada rol", async () => {
    const { app, admin, inventario } = await conAmbasAlertas();

    const deAdmin = await listar(app, admin, "?status=ACTIVA").expect(200);
    expect(deAdmin.body.total).toBe(2);
    expect((await contar(app, admin)).body).toEqual({ active: 2 });

    const deInventario = await listar(app, inventario, "?status=ACTIVA").expect(200);
    expect(deInventario.body.data.map((a: { type: string }) => a.type)).toEqual(["STOCK_BAJO"]);
    expect((await contar(app, inventario)).body).toEqual({ active: deInventario.body.total });
  });

  it("BR-42 INVENTARIO no ve las alertas de margen ni siquiera filtrando por ese tipo", async () => {
    const { app, inventario } = await conAmbasAlertas();
    const res = await listar(app, inventario, "?type=MARGEN_BAJO").expect(200);
    expect(res.body).toMatchObject({ data: [], total: 0 });
    expect(JSON.stringify((await listar(app, inventario)).body)).not.toContain("Bistec");
    // El estado del correo es asunto del administrador.
    const stock = await listar(app, inventario, "?type=STOCK_BAJO").expect(200);
    expect(stock.body.data[0]).not.toHaveProperty("emailSent");
  });

  it("BR-42 la compra de INVENTARIO no le informa las alertas de margen que provoca", async () => {
    const { app, admin, inventario, notifier } = await contexto();
    const carne = await crearIngredienteConPrecio(app, admin, "Carne de res");
    await crearPlatoActivo(app, admin, "Bistec", [{ ingredientId: carne, quantity: "250" }]);
    await asentar(app);

    const res = await request(app)
      .post(`/api/v1/ingredients/${carne}/purchases`)
      .set(inventario)
      .send({ purchasedAt: "2026-12-09", quantity: "5", unit: "KG", totalPrice: "200.00" })
      .expect(201);

    expect(res.body.alertsTriggered).toEqual([]);
    // La alerta existe y el administrador sí la ve.
    expect((await contar(app, admin)).body).toEqual({ active: 1 });
    await flushAlertEmails();
    expect(notifier.sent).toHaveLength(1);
  });

  it("BR-42 RRHH no puede leer alertas ni el contador", async () => {
    const { app, rrhh } = await conAmbasAlertas();
    await listar(app, rrhh).expect(403);
    await contar(app, rrhh).expect(403);
  });

  it("sin sesión responde 401", async () => {
    const { app } = await contexto();
    await request(app).get("/api/v1/alerts").expect(401);
    await request(app).get("/api/v1/alerts/count").expect(401);
  });

  it("los filtros y la paginación validan la consulta", async () => {
    const { app, admin } = await conAmbasAlertas();
    await listar(app, admin, "?status=OTRA").expect(400);
    await listar(app, admin, "?type=OTRO").expect(400);
    await listar(app, admin, "?pageSize=0").expect(400);
    const pagina = await listar(app, admin, "?status=ACTIVA&pageSize=1&page=2").expect(200);
    expect(pagina.body).toMatchObject({ page: 2, pageSize: 1, total: 2 });
    expect(pagina.body.data).toHaveLength(1);
  });
});
