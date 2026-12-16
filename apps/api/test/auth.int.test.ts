import { SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, TEST_PASSWORD } from "./helpers/memory";

describe("IT-AUTH-01: POST /api/v1/auth/login", () => {
  it("AC-AUTH-01 credenciales válidas devuelven token y usuario sin hash", async () => {
    const { app, seeded } = await buildTestApp();
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "Admin@Demo.local", password: TEST_PASSWORD })
      .expect(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe("8h");
    expect(res.body.user).toMatchObject({
      id: seeded.admin.id,
      email: "admin@demo.local",
      role: "ADMIN",
      active: true,
    });
    // AC-AUTH-05 / BR-44: el hash nunca sale.
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2|password/i);
  });

  it("el token del login sirve para GET /auth/me", async () => {
    const { app } = await buildTestApp();
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "cocina@demo.local", password: TEST_PASSWORD });
    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${login.body.token}`)
      .expect(200);
    expect(me.body).toMatchObject({ email: "cocina@demo.local", role: "INVENTARIO" });
    expect(me.body).not.toHaveProperty("passwordHash");
  });

  it("AC-AUTH-01 contraseña errónea, correo inexistente y usuario inactivo dan el mismo 401 genérico", async () => {
    const { app } = await buildTestApp();
    const intentos = [
      { email: "admin@demo.local", password: "incorrecta-123" },
      { email: "no-existe@demo.local", password: TEST_PASSWORD },
      { email: "baja@demo.local", password: TEST_PASSWORD },
    ];
    const cuerpos = [];
    for (const intento of intentos) {
      const res = await request(app).post("/api/v1/auth/login").send(intento).expect(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
      cuerpos.push(res.body);
    }
    expect(cuerpos[1]).toEqual(cuerpos[0]);
    expect(cuerpos[2]).toEqual(cuerpos[0]);
  });

  it("un cuerpo inválido responde 400 VALIDATION_ERROR", async () => {
    const { app } = await buildTestApp();
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "no-es-correo" })
      .expect(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("IT-AUTH-01: token en endpoints protegidos", () => {
  it("AC-AUTH-02 sin token responde 401", async () => {
    const { app } = await buildTestApp();
    for (const ruta of ["/api/v1/auth/me", "/api/v1/users", "/api/v1/settings"]) {
      const res = await request(app).get(ruta).expect(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("AC-AUTH-02 token inválido o manipulado responde 401", async () => {
    const { app, tokenFor, seeded } = await buildTestApp();
    const valido = await tokenFor(seeded.admin);
    for (const malo of ["basura", `${valido}x`, `${valido.slice(0, -4)}AAAA`]) {
      await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${malo}`).expect(401);
    }
    await request(app).get("/api/v1/auth/me").set("Authorization", `Basic ${valido}`).expect(401);
  });

  it("AC-AUTH-02 un token vencido responde 401", async () => {
    const { app, env, seeded } = await buildTestApp();
    const vencido = await new SignJWT({ role: "ADMIN" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(seeded.admin.id)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(new TextEncoder().encode(env.jwtSecret));
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${vencido}`).expect(401);
  });

  it("un token firmado con otro secreto responde 401", async () => {
    const { app, seeded } = await buildTestApp();
    const ajeno = await new SignJWT({ role: "ADMIN" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(seeded.admin.id)
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("otro-secreto-distinto-0123456789abcdef"));
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${ajeno}`).expect(401);
  });

  it("BR-45 un usuario desactivado pierde el acceso aunque su token no haya vencido", async () => {
    const { app, tokenFor, seeded } = await buildTestApp();
    const token = await tokenFor(seeded.inactivo);
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  });

  it("el rol se toma de la BD, no del token (un cambio de rol aplica de inmediato)", async () => {
    const { app, users, tokenFor, seeded } = await buildTestApp();
    const token = await tokenFor(seeded.admin);
    await request(app).get("/api/v1/users").set("Authorization", `Bearer ${token}`).expect(200);
    await users.update(seeded.admin.id, { role: "RRHH" });
    await request(app).get("/api/v1/users").set("Authorization", `Bearer ${token}`).expect(403);
  });
});

describe("IT-AUTH-01: endurecimiento del token (AC-AUTH-02)", () => {
  const sign = (secret: string, alg: "HS256" | "HS512", build: (jwt: SignJWT) => SignJWT) =>
    build(new SignJWT({ role: "ADMIN" }).setProtectedHeader({ alg })).sign(
      new TextEncoder().encode(secret),
    );

  it("un token sin exp se rechaza con 401", async () => {
    const { app, env, seeded } = await buildTestApp();
    const token = await sign(env.jwtSecret, "HS256", (jwt) => jwt.setSubject(seeded.admin.id));
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  });

  it("un token sin sub se rechaza con 401", async () => {
    const { app, env } = await buildTestApp();
    const token = await sign(env.jwtSecret, "HS256", (jwt) => jwt.setExpirationTime("1h"));
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  });

  it("un token firmado con HS512 se rechaza con 401 (solo HS256)", async () => {
    const { app, env, seeded } = await buildTestApp();
    const token = await sign(env.jwtSecret, "HS512", (jwt) =>
      jwt.setSubject(seeded.admin.id).setExpirationTime("1h"),
    );
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  });

  it("un token con alg none se rechaza con 401", async () => {
    const { app, seeded } = await buildTestApp();
    const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const token = `${b64({ alg: "none", typ: "JWT" })}.${b64({
      sub: seeded.admin.id,
      role: "ADMIN",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}.`;
    await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(401);
  });
});

describe("POST /auth/login: límite de intentos (BR-44)", () => {
  it("responde 429 RATE_LIMITED con el formato de errores tras superar el límite", async () => {
    const { app } = await buildTestApp({ loginRateLimit: { limit: 3, windowMs: 60_000 } });
    const intento = () =>
      request(app).post("/api/v1/auth/login").send({ email: "admin@demo.local", password: "mala" });
    for (let i = 0; i < 3; i++) await intento().expect(401);
    const res = await intento().expect(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
    expect(res.headers["retry-after"]).toBeDefined();
  });

  it("el límite solo aplica al login, no a otros endpoints", async () => {
    const { app, tokenFor, seeded } = await buildTestApp({
      loginRateLimit: { limit: 1, windowMs: 60_000 },
    });
    const token = await tokenFor(seeded.admin);
    for (let i = 0; i < 3; i++) {
      await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`).expect(200);
    }
  });
});
