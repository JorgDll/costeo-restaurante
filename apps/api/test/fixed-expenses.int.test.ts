import request from "supertest";
import { describe, expect, it } from "vitest";
import { type Auth, fixedClock } from "./helpers/hr";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S3-03: gastos fijos (docs/TESTS.md) con repositorios en memoria.
 * AC-S3-03: anual = monto/12 por mes de vigencia; fuera de vigencia no cuenta (BR-30).
 */

async function contexto() {
  const ctx = await buildTestApp({}, { clock: fixedClock });
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
  const inventario: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  return { ...ctx, admin, rrhh, inventario };
}

function gasto(overrides: Record<string, unknown> = {}) {
  return {
    category: "ALQUILER",
    description: "Alquiler del local",
    amount: "1200.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
    ...overrides,
  };
}

describe("IT-S3-03: gastos fijos (BR-30)", () => {
  it("BR-30 crea un gasto mensual y lo devuelve con su aporte al mes en curso", async () => {
    const { app, admin } = await contexto();
    const res = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(admin)
      .send(gasto())
      .expect(201);
    expect(res.body).toMatchObject({
      category: "ALQUILER",
      amount: "1200.00",
      periodicity: "MENSUAL",
      startsOn: "2026-01-01",
      endsOn: null,
      active: true,
      monthAmount: "1200.00",
      inForce: true,
    });
  });

  it("AC-S3-03 un gasto anual aporta monto ÷ 12 y el total suma lo vigente", async () => {
    const { app, admin } = await contexto();
    const post = (body: object) =>
      request(app).post("/api/v1/fixed-expenses").set(admin).send(body).expect(201);
    await post(gasto());
    await post(
      gasto({ category: "OTROS", description: "Licencia", amount: "240", periodicity: "ANUAL" }),
    );
    await post(
      gasto({ category: "GAS", description: "Gas viejo", amount: "90", endsOn: "2026-03-31" }),
    );
    await post(
      gasto({ category: "AGUA", description: "Agua nueva", amount: "45", startsOn: "2027-02-01" }),
    );

    const res = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-12")
      .set(admin)
      .expect(200);
    expect(res.body).toMatchObject({ month: "2026-12", total: 4, monthTotal: "1220.00" });
    const byName = Object.fromEntries(
      res.body.data.map((e: { description: string }) => [e.description, e]),
    );
    expect(byName.Licencia).toMatchObject({ monthAmount: "20.00", inForce: true });
    expect(byName["Gas viejo"]).toMatchObject({ monthAmount: "0.00", inForce: false });
    expect(byName["Agua nueva"]).toMatchObject({ monthAmount: "0.00", inForce: false });

    // En marzo el gas todavía cuenta (el mes de su fin entra completo) y la licencia sigue.
    const marzo = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-03")
      .set(admin)
      .expect(200);
    expect(marzo.body.monthTotal).toBe("1310.00");
  });

  it("sin month usa el mes en curso (Panamá)", async () => {
    const { app, admin } = await contexto();
    await request(app).post("/api/v1/fixed-expenses").set(admin).send(gasto()).expect(201);
    const res = await request(app).get("/api/v1/fixed-expenses").set(admin).expect(200);
    expect(res.body.month).toBe("2026-12");
    expect(res.body.monthTotal).toBe("1200.00");
  });

  it("el total del mes cubre todos los gastos aunque la lista se pagine", async () => {
    const { app, admin } = await contexto();
    for (const n of [1, 2, 3]) {
      await request(app)
        .post("/api/v1/fixed-expenses")
        .set(admin)
        .send(gasto({ description: `Gasto ${n}`, amount: "100" }))
        .expect(201);
    }
    const res = await request(app)
      .get("/api/v1/fixed-expenses?pageSize=2&page=2")
      .set(admin)
      .expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body).toMatchObject({ total: 3, monthTotal: "300.00", page: 2, pageSize: 2 });
  });

  it("valida categoría, periodicidad, monto, fechas y campos desconocidos", async () => {
    const { app, admin } = await contexto();
    const malos = [
      gasto({ category: "LUZ" }),
      gasto({ periodicity: "SEMANAL" }),
      gasto({ amount: "0" }),
      gasto({ amount: "-5" }),
      gasto({ amount: "12.345" }),
      gasto({ amount: 100 }),
      gasto({ description: "  " }),
      gasto({ startsOn: "01/01/2026" }),
      gasto({ endsOn: "2025-12-31" }),
      gasto({ extra: true }),
    ];
    for (const body of malos) {
      const res = await request(app)
        .post("/api/v1/fixed-expenses")
        .set(admin)
        .send(body)
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("edita monto, periodicidad y vigencia", async () => {
    const { app, admin } = await contexto();
    const { body } = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(admin)
      .send(gasto())
      .expect(201);
    const res = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ amount: "1300", periodicity: "ANUAL", endsOn: "2026-12-31" })
      .expect(200);
    expect(res.body).toMatchObject({
      amount: "1300.00",
      periodicity: "ANUAL",
      endsOn: "2026-12-31",
      monthAmount: "108.33",
    });
    const quitar = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ endsOn: null })
      .expect(200);
    expect(quitar.body.endsOn).toBeNull();
  });

  it("el fin no puede ser anterior al inicio, ni al editar", async () => {
    const { app, admin } = await contexto();
    const { body } = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(admin)
      .send(gasto())
      .expect(201);
    const a = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ endsOn: "2025-12-31" })
      .expect(400);
    expect(a.body.error.details[0].path).toBe("endsOn");
    await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ startsOn: "2026-06-01", endsOn: "2026-05-01" })
      .expect(400);
  });

  it("desactivar fija el fin en hoy: los meses pasados cuentan y los siguientes no; reactivar lo borra", async () => {
    const { app, admin } = await contexto();
    const { body } = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(admin)
      .send(gasto())
      .expect(201);
    const baja = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    expect(baja.body).toMatchObject({
      active: false,
      endsOn: "2026-12-16",
      monthAmount: "1200.00",
    });

    const pasado = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-06")
      .set(admin)
      .expect(200);
    expect(pasado.body.monthTotal).toBe("1200.00");
    const futuro = await request(app)
      .get("/api/v1/fixed-expenses?month=2027-01")
      .set(admin)
      .expect(200);
    expect(futuro.body.monthTotal).toBe("0.00");

    const filtro = await request(app)
      .get("/api/v1/fixed-expenses?active=false")
      .set(admin)
      .expect(200);
    expect(filtro.body.total).toBe(1);

    const alta = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ active: true })
      .expect(200);
    expect(alta.body).toMatchObject({ active: true, endsOn: null });
  });

  it("BR-45 reactivar no deshace un fin que ya pasó: 400 y los meses intermedios no cambian", async () => {
    const { app, admin } = await contexto();
    const { body } = await request(app)
      .post("/api/v1/fixed-expenses")
      .set(admin)
      .send(gasto({ startsOn: "2026-01-01", endsOn: "2026-06-30" }))
      .expect(201);
    await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    const antes = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-09")
      .set(admin)
      .expect(200);

    const res = await request(app)
      .patch(`/api/v1/fixed-expenses/${body.id}`)
      .set(admin)
      .send({ active: true })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("active");
    expect(res.body.error.details[0].message).toMatch(/nuevo gasto/);

    const despues = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-09")
      .set(admin)
      .expect(200);
    expect(despues.body.monthTotal).toBe("0.00");
    expect(despues.body.monthTotal).toBe(antes.body.monthTotal);
    const junio = await request(app)
      .get("/api/v1/fixed-expenses?month=2026-06")
      .set(admin)
      .expect(200);
    expect(junio.body.monthTotal).toBe("1200.00");
  });

  it("404 si no existe, 400 si el id o el cuerpo no valen", async () => {
    const { app, admin } = await contexto();
    await request(app)
      .patch("/api/v1/fixed-expenses/00000000-0000-4000-8000-000000000000")
      .set(admin)
      .send({ active: false })
      .expect(404);
    await request(app)
      .patch("/api/v1/fixed-expenses/uno")
      .set(admin)
      .send({ active: false })
      .expect(400);
    await request(app)
      .patch("/api/v1/fixed-expenses/00000000-0000-4000-8000-000000000000")
      .set(admin)
      .send({})
      .expect(400);
  });

  it("valida el mes de la consulta", async () => {
    const { app, admin } = await contexto();
    await request(app).get("/api/v1/fixed-expenses?month=2026-13").set(admin).expect(400);
    await request(app).get("/api/v1/fixed-expenses?active=quizas").set(admin).expect(400);
  });

  it("BR-42 solo ADMIN: RRHH e INVENTARIO reciben 403", async () => {
    const { app, admin, rrhh, inventario } = await contexto();
    await request(app).get("/api/v1/fixed-expenses").set(admin).expect(200);
    for (const auth of [rrhh, inventario]) {
      await request(app).get("/api/v1/fixed-expenses").set(auth).expect(403);
      await request(app).post("/api/v1/fixed-expenses").set(auth).send(gasto()).expect(403);
    }
    await request(app).get("/api/v1/fixed-expenses").expect(401);
  });
});
