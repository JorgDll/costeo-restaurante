import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, TEST_PASSWORD } from "./helpers/memory";

async function adminAgent() {
  const ctx = await buildTestApp();
  const token = await ctx.tokenFor(ctx.seeded.admin);
  const auth = { Authorization: `Bearer ${token}` };
  return { ...ctx, auth };
}

describe("GET /api/v1/users", () => {
  it("lista paginada sin hash de contraseña (AC-AUTH-05)", async () => {
    const { app, auth } = await adminAgent();
    const res = await request(app).get("/api/v1/users?page=1&pageSize=2").set(auth).expect(200);
    expect(res.body).toMatchObject({ page: 1, pageSize: 2, total: 4 });
    expect(res.body.data).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/i);
  });

  it("rechaza una paginación inválida con 400", async () => {
    const { app, auth } = await adminAgent();
    await request(app).get("/api/v1/users?pageSize=1000").set(auth).expect(400);
  });
});

describe("POST /api/v1/users", () => {
  it("crea un usuario con hash argon2 y no devuelve la contraseña (BR-44, AC-AUTH-05)", async () => {
    const { app, auth, users } = await adminAgent();
    const res = await request(app)
      .post("/api/v1/users")
      .set(auth)
      .send({
        email: "Nueva@Demo.local",
        fullName: "Nueva Persona",
        role: "RRHH",
        password: "ClaveNueva1234",
      })
      .expect(201);
    expect(res.body).toMatchObject({ email: "nueva@demo.local", role: "RRHH", active: true });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password|argon2/i);
    const guardado = await users.findByEmail("nueva@demo.local");
    expect(guardado?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(guardado?.passwordHash).not.toContain("ClaveNueva1234");
    // La cuenta nueva ya puede iniciar sesión.
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "nueva@demo.local", password: "ClaveNueva1234" })
      .expect(200);
  });

  it("un correo repetido responde 409 CONFLICT", async () => {
    const { app, auth } = await adminAgent();
    const res = await request(app)
      .post("/api/v1/users")
      .set(auth)
      .send({
        email: "cocina@demo.local",
        fullName: "Otra",
        role: "INVENTARIO",
        password: "ClaveNueva1234",
      })
      .expect(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("BR-41 un rol inexistente o una contraseña corta responden 400", async () => {
    const { app, auth } = await adminAgent();
    const base = { email: "x@demo.local", fullName: "X", role: "RRHH", password: "ClaveNueva1234" };
    await request(app)
      .post("/api/v1/users")
      .set(auth)
      .send({ ...base, role: "GERENTE" })
      .expect(400);
    await request(app)
      .post("/api/v1/users")
      .set(auth)
      .send({ ...base, password: "corta" })
      .expect(400);
  });
});

describe("PATCH /api/v1/users/:id", () => {
  it("cambia el rol, edita el nombre y desactiva (BR-45: no se borra)", async () => {
    const { app, auth, seeded, users } = await adminAgent();
    const res = await request(app)
      .patch(`/api/v1/users/${seeded.rrhh.id}`)
      .set(auth)
      .send({ role: "INVENTARIO", fullName: "Nombre Nuevo", active: false })
      .expect(200);
    expect(res.body).toMatchObject({ role: "INVENTARIO", fullName: "Nombre Nuevo", active: false });
    expect(users.all()).toHaveLength(4);
  });

  it("restablecer la contraseña guarda un hash nuevo", async () => {
    const { app, auth, seeded } = await adminAgent();
    await request(app)
      .patch(`/api/v1/users/${seeded.inventario.id}`)
      .set(auth)
      .send({ password: "ClaveRestablecida9" })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "cocina@demo.local", password: TEST_PASSWORD })
      .expect(401);
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "cocina@demo.local", password: "ClaveRestablecida9" })
      .expect(200);
  });

  it("un usuario desactivado ya no puede iniciar sesión", async () => {
    const { app, auth, seeded } = await adminAgent();
    await request(app)
      .patch(`/api/v1/users/${seeded.rrhh.id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "rrhh@demo.local", password: TEST_PASSWORD })
      .expect(401);
  });

  it("el administrador no puede desactivarse ni quitarse el rol a sí mismo (409)", async () => {
    const { app, auth, seeded } = await adminAgent();
    await request(app)
      .patch(`/api/v1/users/${seeded.admin.id}`)
      .set(auth)
      .send({ active: false })
      .expect(409);
    await request(app)
      .patch(`/api/v1/users/${seeded.admin.id}`)
      .set(auth)
      .send({ role: "RRHH" })
      .expect(409);
    await request(app)
      .patch(`/api/v1/users/${seeded.admin.id}`)
      .set(auth)
      .send({ fullName: "Yo mismo" })
      .expect(200);
  });

  it("404 si no existe, 400 si el id no es UUID, 409 si el correo ya está tomado", async () => {
    const { app, auth, seeded } = await adminAgent();
    await request(app)
      .patch("/api/v1/users/00000000-0000-4000-8000-000000000000")
      .set(auth)
      .send({ active: false })
      .expect(404);
    await request(app).patch("/api/v1/users/abc").set(auth).send({ active: false }).expect(400);
    await request(app)
      .patch(`/api/v1/users/${seeded.rrhh.id}`)
      .set(auth)
      .send({ email: "cocina@demo.local" })
      .expect(409);
  });

  it("no acepta modificar passwordHash directamente (400)", async () => {
    const { app, auth, seeded } = await adminAgent();
    await request(app)
      .patch(`/api/v1/users/${seeded.rrhh.id}`)
      .set(auth)
      .send({ passwordHash: "x" })
      .expect(400);
  });
});
