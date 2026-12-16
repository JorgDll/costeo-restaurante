import request from "supertest";
import { describe, expect, it } from "vitest";
import { type Auth, crearEmpleado, fixedClock, registrarHoras } from "./helpers/hr";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S3-01: empleados y planilla (docs/TESTS.md) sobre repositorios en
 * memoria. AC-S3-02: salarios prorrateados + horas × tarifa + cargas (BR-28, BR-29).
 */

async function contexto() {
  const ctx = await buildTestApp({}, { clock: fixedClock });
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
  const inventario: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  return { ...ctx, admin, rrhh, inventario };
}

describe("IT-S3-01: empleados (BR-26)", () => {
  it("BR-26 crea un empleado fijo y uno por hora con su monto", async () => {
    const { app, rrhh } = await contexto();
    const fijo = await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "900",
      fullName: "Marcela Ortega (demo)",
    }).expect(201);
    expect(fijo.body).toMatchObject({
      payType: "FIJO",
      monthlySalary: "900.00",
      hourlyRate: null,
      hiredAt: "2025-09-01",
      terminatedAt: null,
      active: true,
    });
    const hora = await crearEmpleado(app, rrhh, { hourlyRate: "3.25" }).expect(201);
    expect(hora.body).toMatchObject({
      payType: "POR_HORA",
      hourlyRate: "3.25",
      monthlySalary: null,
    });
  });

  it("BR-26 exige el monto de su tipo de pago y rechaza el otro", async () => {
    const { app, rrhh } = await contexto();
    const base = { fullName: "X (demo)", position: "Y", hiredAt: "2026-01-01" };
    const casos = [
      { ...base, payType: "FIJO" },
      { ...base, payType: "POR_HORA" },
      { ...base, payType: "FIJO", monthlySalary: "900", hourlyRate: "3" },
      { ...base, payType: "POR_HORA", hourlyRate: "3", monthlySalary: "900" },
      { ...base, payType: "FIJO", monthlySalary: "0" },
      { ...base, payType: "FIJO", monthlySalary: "-5" },
      { ...base, payType: "MENSUAL", monthlySalary: "900" },
      { ...base, payType: "FIJO", monthlySalary: "900", terminatedAt: "2025-12-31" },
    ];
    for (const body of casos) {
      const res = await request(app).post("/api/v1/employees").set(rrhh).send(body).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("lista paginada por nombre, con búsqueda y filtro de estado", async () => {
    const { app, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, { fullName: "Zoila (demo)", position: "Cajera" }).expect(201);
    await crearEmpleado(app, rrhh, { fullName: "Álvaro (demo)", position: "Cocinero" }).expect(201);
    const baja = await crearEmpleado(app, rrhh, {
      fullName: "Mario (demo)",
      position: "Mesero",
    }).expect(201);
    await request(app)
      .patch(`/api/v1/employees/${baja.body.id}`)
      .set(rrhh)
      .send({ active: false })
      .expect(200);

    const todos = await request(app).get("/api/v1/employees").set(rrhh).expect(200);
    expect(todos.body.total).toBe(3);
    expect(todos.body.data.map((e: { fullName: string }) => e.fullName)).toEqual([
      "Mario (demo)",
      "Zoila (demo)",
      "Álvaro (demo)",
    ]);
    const activos = await request(app).get("/api/v1/employees?active=true").set(rrhh).expect(200);
    expect(activos.body.total).toBe(2);
    const busqueda = await request(app).get("/api/v1/employees?q=cocinero").set(rrhh).expect(200);
    expect(busqueda.body.data).toHaveLength(1);
    const alvaro = await request(app).get("/api/v1/employees?q=alvaro").set(rrhh).expect(200);
    expect(alvaro.body.data).toHaveLength(1);
    const pagina = await request(app)
      .get("/api/v1/employees?page=2&pageSize=2")
      .set(rrhh)
      .expect(200);
    expect(pagina.body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(pagina.body.data).toHaveLength(1);
  });

  it("detalle, 404 y 400 por id inválido", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh).expect(201);
    const detalle = await request(app).get(`/api/v1/employees/${body.id}`).set(rrhh).expect(200);
    expect(detalle.body.id).toBe(body.id);
    await request(app)
      .get("/api/v1/employees/00000000-0000-4000-8000-000000000000")
      .set(rrhh)
      .expect(404);
    await request(app).get("/api/v1/employees/uno").set(rrhh).expect(400);
  });

  it("edita nombre, cargo y tarifa; el tipo de pago no se edita", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh).expect(201);
    const editado = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ position: "Jefe de sala", hourlyRate: "4" })
      .expect(200);
    expect(editado.body).toMatchObject({ position: "Jefe de sala", hourlyRate: "4.00" });

    const tipo = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ payType: "FIJO" });
    expect(tipo.status).toBe(400);
    const sueldo = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ monthlySalary: "900" })
      .expect(400);
    expect(sueldo.body.error.details[0].path).toBe("monthlySalary");
    await request(app).patch(`/api/v1/employees/${body.id}`).set(rrhh).send({}).expect(400);
    await request(app)
      .patch("/api/v1/employees/00000000-0000-4000-8000-000000000000")
      .set(rrhh)
      .send({ position: "X" })
      .expect(404);
  });

  it("BR-45 desactivar fija la salida en hoy y reactivar la borra", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "900",
    }).expect(201);
    const baja = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ active: false })
      .expect(200);
    expect(baja.body).toMatchObject({ active: false, terminatedAt: "2026-12-16" });
    const alta = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ active: true })
      .expect(200);
    expect(alta.body).toMatchObject({ active: true, terminatedAt: null });
  });

  it("BR-45 reactivar no deshace una salida que ya pasó: 400 y la planilla de los meses intermedios no cambia", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "3000",
      hiredAt: "2026-01-01",
      terminatedAt: "2026-06-30",
    }).expect(201);
    await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ active: false })
      .expect(200);
    const antes = await request(app).get("/api/v1/payroll?month=2026-09").set(rrhh).expect(200);

    const res = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ active: true })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("active");
    expect(res.body.error.details[0].message).toMatch(/nuevo ingreso/);

    const detalle = await request(app).get(`/api/v1/employees/${body.id}`).set(rrhh).expect(200);
    expect(detalle.body).toMatchObject({ active: false, terminatedAt: "2026-06-30" });
    const despues = await request(app).get("/api/v1/payroll?month=2026-09").set(rrhh).expect(200);
    expect(despues.body).toEqual(antes.body);
    expect(despues.body.employees).toEqual([]);
    const junio = await request(app).get("/api/v1/payroll?month=2026-06").set(rrhh).expect(200);
    expect(junio.body.subtotal).toBe("3000.00");
  });

  it("BR-27 cambiar el ingreso o la salida no puede dejar jornadas fuera (400 con el campo)", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh, { hiredAt: "2026-03-10" }).expect(201);
    await registrarHoras(app, rrhh, body.id, "2026-03-15", "8").expect(201);
    await registrarHoras(app, rrhh, body.id, "2026-04-20", "8").expect(201);
    const patch = (data: object) =>
      request(app).patch(`/api/v1/employees/${body.id}`).set(rrhh).send(data);

    const ingreso = await patch({ hiredAt: "2026-03-16" }).expect(400);
    expect(ingreso.body.error.details[0].path).toBe("hiredAt");
    const salida = await patch({ terminatedAt: "2026-04-19" }).expect(400);
    expect(salida.body.error.details[0].path).toBe("terminatedAt");
    await patch({ hiredAt: "2026-03-15", terminatedAt: "2026-04-20" }).expect(200);
    // Sin cambiar fechas, desactivar sigue funcionando.
    await patch({ fullName: "Otro nombre (demo)" }).expect(200);
  });

  it("la fecha de salida no puede ser anterior al ingreso", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh).expect(201);
    const res = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ terminatedAt: "2025-01-01" })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("terminatedAt");
    const ok = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ terminatedAt: "2026-06-30" })
      .expect(200);
    expect(ok.body.terminatedAt).toBe("2026-06-30");
    const borrada = await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ terminatedAt: null })
      .expect(200);
    expect(borrada.body.terminatedAt).toBeNull();
  });

  it("BR-42 RRHH y ADMIN entran; INVENTARIO recibe 403 en todo el módulo", async () => {
    const { app, admin, rrhh, inventario } = await contexto();
    await request(app).get("/api/v1/employees").set(admin).expect(200);
    await request(app).get("/api/v1/employees").set(rrhh).expect(200);
    await request(app).get("/api/v1/employees").set(inventario).expect(403);
    await request(app).get("/api/v1/payroll?month=2026-12").set(inventario).expect(403);
    await crearEmpleado(app, inventario).expect(403);
    await request(app).get("/api/v1/employees").expect(401);
  });
});

describe("IT-S3-01: planilla del mes (AC-S3-02, BR-28, BR-29)", () => {
  it("AC-S3-02 planilla $5,600.00 → cargas $943.60 → total $6,543.60", async () => {
    const { app, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "2400",
      fullName: "Fijo A (demo)",
    }).expect(201);
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "2400",
      fullName: "Fijo B (demo)",
    }).expect(201);
    const hora = await crearEmpleado(app, rrhh, {
      hourlyRate: "5.00",
      fullName: "Hora C (demo)",
    }).expect(201);
    for (let day = 1; day <= 16; day += 1) {
      await registrarHoras(
        app,
        rrhh,
        hora.body.id,
        `2026-12-${String(day).padStart(2, "0")}`,
        "10",
      ).expect(201);
    }

    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    expect(res.body).toMatchObject({
      month: "2026-12",
      daysInMonth: 31,
      subtotal: "5600.00",
      contributions: {
        css: { pct: "13.25", amount: "742.00" },
        eduInsurance: { pct: "1.50", amount: "84.00" },
        occupationalRisk: { pct: "2.10", amount: "117.60" },
        total: "943.60",
      },
      total: "6543.60",
    });
    expect(res.body.employees).toHaveLength(3);
    const porHora = res.body.employees.find((e: { payType: string }) => e.payType === "POR_HORA");
    expect(porHora).toMatchObject({ hours: "160.000", hourlyRate: "5.00", cost: "800.00" });
  });

  it("BR-28 prorratea el fijo por días activos y respeta ingreso y salida", async () => {
    const { app, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "900",
      fullName: "Entra (demo)",
      hiredAt: "2026-12-16",
    }).expect(201);
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "900",
      fullName: "Sale (demo)",
      terminatedAt: "2026-12-10",
    }).expect(201);
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "900",
      fullName: "Ya salió (demo)",
      terminatedAt: "2026-11-30",
    }).expect(201);

    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    const byName = Object.fromEntries(
      res.body.employees.map((e: { fullName: string }) => [e.fullName, e]),
    );
    expect(byName["Entra (demo)"]).toMatchObject({ activeDays: 16, cost: "464.52" });
    expect(byName["Sale (demo)"]).toMatchObject({ activeDays: 10, cost: "290.32" });
    expect(byName["Ya salió (demo)"]).toBeUndefined();
    // 464.516129… + 290.322580… = 754.838709… → 754.84; cargas 16.85 % = 127.19…
    expect(res.body.subtotal).toBe("754.84");
  });

  it("BR-29 usa las cargas configuradas en settings", async () => {
    const { app, admin, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "1000",
      hiredAt: "2025-01-01",
    }).expect(201);
    await request(app)
      .put("/api/v1/settings")
      .set(admin)
      .send({ cssPct: "10", eduInsurancePct: "0", occupationalRiskPct: "5" })
      .expect(200);
    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    expect(res.body.contributions.total).toBe("150.00");
    expect(res.body.total).toBe("1150.00");
  });

  it("BR-45 un empleado desactivado deja de pesar desde su salida, no antes", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "3100",
    }).expect(201);
    await request(app)
      .patch(`/api/v1/employees/${body.id}`)
      .set(rrhh)
      .send({ active: false })
      .expect(200);
    const diciembre = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    // Salió el 16 de diciembre: 16 días de 31 → $1,600.00.
    expect(diciembre.body.subtotal).toBe("1600.00");
    const enero = await request(app).get("/api/v1/payroll?month=2027-01").set(rrhh).expect(200);
    expect(enero.body.employees).toEqual([]);
    expect(enero.body.total).toBe("0.00");
    const noviembre = await request(app).get("/api/v1/payroll?month=2026-11").set(rrhh).expect(200);
    expect(noviembre.body.subtotal).toBe("3100.00");
  });

  it("BR-28 prorrata en febrero: 28 días en 2027 y 29 en el bisiesto 2028", async () => {
    const { app, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "2800",
      fullName: "Febrero (demo)",
      hiredAt: "2027-02-15",
    }).expect(201);
    const f2027 = await request(app).get("/api/v1/payroll?month=2027-02").set(rrhh).expect(200);
    // 14 de 28 días.
    expect(f2027.body.employees[0]).toMatchObject({ activeDays: 14, cost: "1400.00" });
    expect(f2027.body.subtotal).toBe("1400.00");

    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "2900",
      fullName: "Bisiesto (demo)",
      hiredAt: "2028-02-15",
    }).expect(201);
    const f2028 = await request(app).get("/api/v1/payroll?month=2028-02").set(rrhh).expect(200);
    const bisiesto = f2028.body.employees.find(
      (e: { fullName: string }) => e.fullName === "Bisiesto (demo)",
    );
    // 15 de 29 días.
    expect(bisiesto).toMatchObject({ activeDays: 15, cost: "1500.00" });
  });

  it("BR-28 quien ingresa y sale el mismo día cuenta un día", async () => {
    const { app, rrhh } = await contexto();
    await crearEmpleado(app, rrhh, {
      payType: "FIJO",
      monthlySalary: "3100",
      hiredAt: "2026-12-10",
      terminatedAt: "2026-12-10",
    }).expect(201);
    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    expect(res.body.employees[0]).toMatchObject({ activeDays: 1, cost: "100.00" });
  });

  it("BR-28 un empleado por hora que sale a mitad de mes cobra solo lo trabajado", async () => {
    const { app, rrhh } = await contexto();
    const { body } = await crearEmpleado(app, rrhh, {
      hourlyRate: "3.25",
      terminatedAt: "2026-12-10",
    }).expect(201);
    await registrarHoras(app, rrhh, body.id, "2026-12-05", "8").expect(201);
    await registrarHoras(app, rrhh, body.id, "2026-12-10", "4").expect(201);
    // Después de su salida no se aceptan horas (BR-27).
    await registrarHoras(app, rrhh, body.id, "2026-12-11", "4").expect(400);
    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    expect(res.body.employees[0]).toMatchObject({ hours: "12.000", cost: "39.00" });
  });

  it("el redondeo se hace por línea: tres salarios prorrateados pueden diferir 1 centavo del subtotal", async () => {
    const { app, rrhh } = await contexto();
    for (const n of [1, 2, 3]) {
      await crearEmpleado(app, rrhh, {
        payType: "FIJO",
        monthlySalary: "100",
        fullName: `Redondeo ${n} (demo)`,
        hiredAt: "2026-12-16",
      }).expect(201);
    }
    const res = await request(app).get("/api/v1/payroll?month=2026-12").set(rrhh).expect(200);
    // Cada línea: 100 × 16 ÷ 31 = 51.6129… → 51.61; el subtotal se calcula sin redondear antes.
    expect(res.body.employees.map((e: { cost: string }) => e.cost)).toEqual([
      "51.61",
      "51.61",
      "51.61",
    ]);
    expect(res.body.subtotal).toBe("154.84");
  });

  it("valida el mes", async () => {
    const { app, rrhh } = await contexto();
    await request(app).get("/api/v1/payroll").set(rrhh).expect(400);
    await request(app).get("/api/v1/payroll?month=2026-13").set(rrhh).expect(400);
    await request(app).get("/api/v1/payroll?month=diciembre").set(rrhh).expect(400);
  });
});
