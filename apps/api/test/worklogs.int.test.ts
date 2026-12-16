import request from "supertest";
import { describe, expect, it } from "vitest";
import { type Auth, crearEmpleado, fixedClock, registrarHoras } from "./helpers/hr";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S3-01: jornadas (docs/TESTS.md). AC-S3-01: horas > 24, <= 0 o en fecha
 * futura → 400; un día duplicado para el mismo empleado → 409 (BR-27).
 */

async function contexto() {
  const ctx = await buildTestApp({}, { clock: fixedClock });
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
  const empleado = (await crearEmpleado(ctx.app, rrhh).expect(201)).body.id as string;
  return { ...ctx, admin, rrhh, empleado };
}

describe("IT-S3-01: jornadas (AC-S3-01)", () => {
  it("BR-27 registra una jornada válida y la lista con el total del mes", async () => {
    const { app, rrhh, empleado } = await contexto();
    const created = await registrarHoras(app, rrhh, empleado, "2026-12-08", "8.5").expect(201);
    expect(created.body).toMatchObject({
      employeeId: empleado,
      workDate: "2026-12-08",
      hours: "8.500",
    });
    await registrarHoras(app, rrhh, empleado, "2026-12-09", "6").expect(201);
    await registrarHoras(app, rrhh, empleado, "2026-11-30", "5").expect(201);

    const list = await request(app)
      .get(`/api/v1/employees/${empleado}/work-logs?month=2026-12`)
      .set(rrhh)
      .expect(200);
    expect(list.body.month).toBe("2026-12");
    expect(list.body.totalHours).toBe("14.500");
    expect(list.body.data.map((log: { workDate: string }) => log.workDate)).toEqual([
      "2026-12-08",
      "2026-12-09",
    ]);
  });

  it("BR-27 acepta exactamente 24 horas y rechaza más", async () => {
    const { app, rrhh, empleado } = await contexto();
    await registrarHoras(app, rrhh, empleado, "2026-12-01", "24").expect(201);
    await registrarHoras(app, rrhh, empleado, "2026-12-02", "24.000").expect(201);
    for (const [day, hours] of [
      ["2026-12-03", "24.001"],
      ["2026-12-04", "25"],
      ["2026-12-05", "99"],
    ] as const) {
      const res = await registrarHoras(app, rrhh, empleado, day, hours).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details[0].path).toBe("hours");
    }
  });

  it("BR-27 rechaza horas en 0, negativas o que no son un decimal", async () => {
    const { app, rrhh, empleado } = await contexto();
    for (const hours of ["0", "0.000", "-1", "ocho", ""]) {
      const res = await registrarHoras(app, rrhh, empleado, "2026-12-01", hours).expect(400);
      expect(res.body.error.details[0].path).toBe("hours");
    }
    const noTexto = await request(app)
      .post(`/api/v1/employees/${empleado}/work-logs`)
      .set(rrhh)
      .send({ workDate: "2026-12-01", hours: 8 })
      .expect(400);
    expect(noTexto.body.error.details[0].path).toBe("hours");
  });

  it("BR-27 rechaza una jornada en fecha futura, pero hoy sí", async () => {
    const { app, rrhh, empleado } = await contexto();
    const manana = await registrarHoras(app, rrhh, empleado, "2026-12-17", "8").expect(400);
    expect(manana.body.error.details[0]).toMatchObject({ path: "workDate" });
    await registrarHoras(app, rrhh, empleado, "2026-12-16", "8").expect(201);
  });

  it("BR-27 'hoy' es el día de Panamá, no el de UTC", async () => {
    // 2026-12-17 02:00 UTC = 2026-12-16 21:00 en Panamá: el 17 todavía es futuro.
    const ctx = await buildTestApp({}, { clock: () => new Date("2026-12-17T02:00:00.000Z") });
    const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
    const id = (await crearEmpleado(ctx.app, rrhh).expect(201)).body.id as string;
    await registrarHoras(ctx.app, rrhh, id, "2026-12-17", "8").expect(400);
    await registrarHoras(ctx.app, rrhh, id, "2026-12-16", "8").expect(201);
  });

  it("BR-27 un día repetido del mismo empleado responde 409; de otro empleado no", async () => {
    const { app, rrhh, empleado } = await contexto();
    await registrarHoras(app, rrhh, empleado, "2026-12-08", "8").expect(201);
    const dup = await registrarHoras(app, rrhh, empleado, "2026-12-08", "4").expect(409);
    expect(dup.body.error.code).toBe("CONFLICT");

    const otro = (await crearEmpleado(app, rrhh, { fullName: "Camila Rojas (demo)" }).expect(201))
      .body.id as string;
    await registrarHoras(app, rrhh, otro, "2026-12-08", "8").expect(201);
  });

  it("valida la fecha y el cuerpo", async () => {
    const { app, rrhh, empleado } = await contexto();
    const res = await registrarHoras(app, rrhh, empleado, "08/12/2026", "8").expect(400);
    expect(res.body.error.details[0].path).toBe("workDate");
    await request(app)
      .post(`/api/v1/employees/${empleado}/work-logs`)
      .set(rrhh)
      .send({ workDate: "2026-12-08", hours: "8", extra: 1 })
      .expect(400);
  });

  it("404 si el empleado no existe y 400 si el id no es un UUID", async () => {
    const { app, rrhh } = await contexto();
    await registrarHoras(
      app,
      rrhh,
      "00000000-0000-4000-8000-000000000000",
      "2026-12-08",
      "8",
    ).expect(404);
    await registrarHoras(app, rrhh, "abc", "2026-12-08", "8").expect(400);
  });

  it("BR-45 un empleado desactivado no recibe horas (409) hasta reactivarlo", async () => {
    const { app, rrhh, empleado } = await contexto();
    await request(app)
      .patch(`/api/v1/employees/${empleado}`)
      .set(rrhh)
      .send({ active: false })
      .expect(200);
    await registrarHoras(app, rrhh, empleado, "2026-12-08", "8").expect(409);
    await request(app)
      .patch(`/api/v1/employees/${empleado}`)
      .set(rrhh)
      .send({ active: true })
      .expect(200);
    await registrarHoras(app, rrhh, empleado, "2026-12-08", "8").expect(201);
  });

  it("exige el mes al listar", async () => {
    const { app, rrhh, empleado } = await contexto();
    await request(app).get(`/api/v1/employees/${empleado}/work-logs`).set(rrhh).expect(400);
    await request(app)
      .get(`/api/v1/employees/${empleado}/work-logs?month=2026-13`)
      .set(rrhh)
      .expect(400);
  });

  it("corrige una jornada equivocada con DELETE /work-logs/:id", async () => {
    const { app, rrhh, empleado, employees } = await contexto();
    const ok = await registrarHoras(app, rrhh, empleado, "2026-12-08", "18").expect(201);
    await request(app).delete(`/api/v1/work-logs/${ok.body.id}`).set(rrhh).expect(204);
    expect(employees.allWorkLogs()).toHaveLength(0);
    await request(app).delete(`/api/v1/work-logs/${ok.body.id}`).set(rrhh).expect(404);
    // Ya se puede registrar el día bien.
    await registrarHoras(app, rrhh, empleado, "2026-12-08", "8").expect(201);
  });
});
