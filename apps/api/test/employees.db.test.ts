import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../generated/prisma/client";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import type { AppDeps } from "../src/deps";
import { systemClock } from "../src/lib/clock";
import { hashPassword } from "../src/modules/auth/password";
import { createPrismaDishRepository } from "../src/modules/dishes/repository";
import { createPrismaEmployeeRepository } from "../src/modules/employees/repository";
import { createPrismaFixedExpenseRepository } from "../src/modules/fixed-expenses/repository";
import { createPrismaIngredientRepository } from "../src/modules/ingredients/repository";
import { createPrismaInventoryRepository } from "../src/modules/inventory/repository";
import { createPrismaSettingsRepository } from "../src/modules/settings/repository";
import { createPrismaUserRepository } from "../src/modules/users/repository";
import { fakeEnv } from "./helpers/fakeEnv";
import { TEST_PASSWORD } from "./helpers/memory";

/**
 * IT-DB-06: RRHH contra un PostgreSQL real (docs/TESTS.md). En
 * el CI hay un PostgreSQL 18 con las migraciones aplicadas; sin BD alcanzable
 * la suite se omite sola. Cubre lo que la memoria no puede: el `UNIQUE
 * (employee_id, work_date)` real, los decimales `numeric` de las columnas, la
 * suma de horas con `groupBy` y los gastos fijos con sus fechas `@db.Date`.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "";

/** ¿Hay una BD de pruebas alcanzable? Si no, la suite se omite (docs/TESTS.md). */
async function probeDatabase(url: string): Promise<boolean> {
  try {
    const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    try {
      const ping = client.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
      );
      const timeout = new Promise<false>((resolve) => {
        setTimeout(() => resolve(false), 5_000).unref();
      });
      return await Promise.race([ping, timeout]);
    } finally {
      await client.$disconnect();
    }
  } catch {
    return false;
  }
}

const dbReachable = DATABASE_URL !== "" && (await probeDatabase(DATABASE_URL));

describe.skipIf(!dbReachable)("IT-DB-06: RRHH contra PostgreSQL real", () => {
  const RUN = randomUUID().slice(0, 8);
  const employeeIds: string[] = [];

  let client: PrismaClient;
  let app: Express;
  let auth: { Authorization: string };
  let userId: string;

  /** Empleado de la corrida (nombre único, BR-46: ficticio); lo registra para la limpieza. */
  async function crearEmpleado(overrides: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/v1/employees")
      .set(auth)
      .send({
        fullName: `Empleado IT-DB ${RUN} ${randomUUID().slice(0, 6)} (demo)`,
        position: "Mesero",
        payType: "POR_HORA",
        hourlyRate: "3.25",
        hiredAt: "2025-01-01",
        ...overrides,
      })
      .expect(201);
    employeeIds.push(res.body.id as string);
    return res;
  }

  beforeAll(async () => {
    client = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
    const env = parseEnv({ ...fakeEnv(), DATABASE_URL });
    const deps: AppDeps = {
      users: createPrismaUserRepository(() => client),
      settings: createPrismaSettingsRepository(() => client, env.smtp.alertEmailTo),
      ingredients: createPrismaIngredientRepository(() => client),
      dishes: createPrismaDishRepository(() => client),
      inventory: createPrismaInventoryRepository(() => client),
      employees: createPrismaEmployeeRepository(() => client),
      fixedExpenses: createPrismaFixedExpenseRepository(() => client),
      clock: systemClock,
    };
    app = createApp(env, deps, { loginRateLimit: false, serveWeb: false });

    const email = `it-db-s3-${RUN}@demo.local`;
    const user = await client.user.create({
      data: {
        email,
        passwordHash: await hashPassword(TEST_PASSWORD),
        fullName: `Corrida IT-DB S3 ${RUN}`,
        role: "ADMIN",
      },
    });
    userId = user.id;
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    auth = { Authorization: `Bearer ${login.body.token}` };
  });

  afterAll(async () => {
    if (client === undefined) return;
    try {
      // Orden inverso a las FK RESTRICT: jornadas, empleados y el usuario.
      if (employeeIds.length > 0) {
        await client.workLog.deleteMany({ where: { employeeId: { in: employeeIds } } });
        await client.employee.deleteMany({ where: { id: { in: employeeIds } } });
      }
      if (userId !== undefined) await client.user.delete({ where: { id: userId } });
    } finally {
      await client.$disconnect();
    }
  });

  it("BR-26 guarda el empleado con sus decimales y lo devuelve igual", async () => {
    const fijo = await crearEmpleado({
      payType: "FIJO",
      monthlySalary: "900",
      hourlyRate: undefined,
    });
    expect(fijo.body).toMatchObject({
      monthlySalary: "900.00",
      hourlyRate: null,
      hiredAt: "2025-01-01",
    });
    const row = await client.employee.findUnique({ where: { id: fijo.body.id } });
    expect(row?.monthlySalary?.toFixed(2)).toBe("900.00");
    expect(row?.hourlyRate).toBeNull();
  });

  it("BR-27 el UNIQUE real rechaza el día duplicado con 409 y guarda 3 decimales", async () => {
    const { body } = await crearEmpleado();
    const url = `/api/v1/employees/${body.id}/work-logs`;
    const first = await request(app)
      .post(url)
      .set(auth)
      .send({ workDate: "2026-12-08", hours: "8.5" })
      .expect(201);
    expect(first.body.hours).toBe("8.500");
    const dup = await request(app)
      .post(url)
      .set(auth)
      .send({ workDate: "2026-12-08", hours: "2" })
      .expect(409);
    expect(dup.body.error.code).toBe("CONFLICT");
    await request(app).post(url).set(auth).send({ workDate: "2999-01-01", hours: "2" }).expect(400);
    await request(app)
      .post(url)
      .set(auth)
      .send({ workDate: "2026-12-09", hours: "24.001" })
      .expect(400);

    const stored = await client.workLog.findMany({ where: { employeeId: body.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.hours.toFixed(3)).toBe("8.500");
  });

  it("BR-28 la planilla suma las horas del mes con groupBy y prorratea el fijo", async () => {
    const hora = await crearEmpleado({ hourlyRate: "5.00" });
    const fijo = await crearEmpleado({
      payType: "FIJO",
      monthlySalary: "3100",
      hourlyRate: undefined,
      hiredAt: "2026-03-16",
    });
    for (const [day, hours] of [
      ["2026-03-01", "8"],
      ["2026-03-02", "7.5"],
    ] as const) {
      await request(app)
        .post(`/api/v1/employees/${hora.body.id}/work-logs`)
        .set(auth)
        .send({ workDate: day, hours })
        .expect(201);
    }

    const res = await request(app).get("/api/v1/payroll?month=2026-03").set(auth).expect(200);
    const line = (id: string) =>
      res.body.employees.find((e: { employeeId: string }) => e.employeeId === id);
    expect(line(hora.body.id)).toMatchObject({ hours: "15.500", cost: "77.50" });
    // Ingresa el 16 de marzo: 16 días de 31 → $3,100 × 16 ÷ 31 = $1,600.00.
    expect(line(fijo.body.id)).toMatchObject({ activeDays: 16, cost: "1600.00" });
    expect(res.body.contributions.css.pct).toBe("13.25");

    const logs = await request(app)
      .get(`/api/v1/employees/${hora.body.id}/work-logs?month=2026-03`)
      .set(auth)
      .expect(200);
    expect(logs.body.totalHours).toBe("15.500");
  });

  it("BR-27 DELETE /work-logs/:id borra la jornada y un segundo intento da 404", async () => {
    const { body } = await crearEmpleado();
    const log = await request(app)
      .post(`/api/v1/employees/${body.id}/work-logs`)
      .set(auth)
      .send({ workDate: "2026-12-10", hours: "6" })
      .expect(201);
    await request(app).delete(`/api/v1/work-logs/${log.body.id}`).set(auth).expect(204);
    await request(app).delete(`/api/v1/work-logs/${log.body.id}`).set(auth).expect(404);
  });

  it("BR-27 cambiar ingreso o salida que deja jornadas fuera responde 400 (workLogSpan real)", async () => {
    const { body } = await crearEmpleado({ hiredAt: "2026-03-10" });
    for (const workDate of ["2026-03-15", "2026-04-20"]) {
      await request(app)
        .post(`/api/v1/employees/${body.id}/work-logs`)
        .set(auth)
        .send({ workDate, hours: "8" })
        .expect(201);
    }
    const patch = (data: object) =>
      request(app).patch(`/api/v1/employees/${body.id}`).set(auth).send(data);
    const ingreso = await patch({ hiredAt: "2026-03-16" }).expect(400);
    expect(ingreso.body.error.details[0].path).toBe("hiredAt");
    const salida = await patch({ terminatedAt: "2026-04-19" }).expect(400);
    expect(salida.body.error.details[0].path).toBe("terminatedAt");
    await patch({ hiredAt: "2026-03-15", terminatedAt: "2026-04-20" }).expect(200);
  });

  it("BR-26 la BD rechaza un empleado con el monto del otro tipo de pago", async () => {
    const { body } = await crearEmpleado({
      payType: "FIJO",
      monthlySalary: "900",
      hourlyRate: undefined,
    });
    await expect(
      client.$executeRaw`UPDATE employees SET hourly_rate = 3.25 WHERE id = ${body.id}::uuid`,
    ).rejects.toThrow();
  });
});
