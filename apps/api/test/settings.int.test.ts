import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, DEFAULT_SETTINGS } from "./helpers/memory";

async function adminAgent() {
  const ctx = await buildTestApp();
  return { ...ctx, auth: { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` } };
}

describe("/api/v1/settings", () => {
  it("GET devuelve los valores por defecto con decimales como string (BR-02, BR-18, BR-29, BR-34)", async () => {
    const { app, auth } = await adminAgent();
    const res = await request(app).get("/api/v1/settings").set(auth).expect(200);
    expect(res.body).toEqual(DEFAULT_SETTINGS);
    expect(typeof res.body.minMarginPct).toBe("string");
  });

  it("PUT actualiza lo enviado y conserva el resto", async () => {
    const { app, auth } = await adminAgent();
    const res = await request(app)
      .put("/api/v1/settings")
      .set(auth)
      .send({
        minMarginPct: "35.50",
        sellsAlcohol: true,
        taxRatePct: "7.00",
        alertEmailTo: "dueno@demo.local",
      })
      .expect(200);
    expect(res.body).toMatchObject({
      minMarginPct: "35.50",
      sellsAlcohol: true,
      alertEmailTo: "dueno@demo.local",
      cssPct: "13.25",
    });
    const releido = await request(app).get("/api/v1/settings").set(auth);
    expect(releido.body.minMarginPct).toBe("35.50");
  });

  it.each(["100", "100.00", "120", "-5", "abc"])(
    "BR-18 un margen mínimo de %s se rechaza con 400",
    async (valor) => {
      const { app, auth } = await adminAgent();
      const res = await request(app)
        .put("/api/v1/settings")
        .set(auth)
        .send({ minMarginPct: valor })
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details[0].path).toBe("minMarginPct");
    },
  );

  it("BR-02 rechaza porcentajes enviados como number", async () => {
    const { app, auth } = await adminAgent();
    await request(app).put("/api/v1/settings").set(auth).send({ cssPct: 13.25 }).expect(400);
  });

  it("BR-29 rechaza cargas patronales fuera de 0 a 100", async () => {
    const { app, auth } = await adminAgent();
    await request(app)
      .put("/api/v1/settings")
      .set(auth)
      .send({ occupationalRiskPct: "101" })
      .expect(400);
    await request(app)
      .put("/api/v1/settings")
      .set(auth)
      .send({ eduInsurancePct: "1.50", cssPct: "13.25" })
      .expect(200);
  });

  it("rechaza un correo de alertas inválido y un cuerpo vacío", async () => {
    const { app, auth } = await adminAgent();
    await request(app).put("/api/v1/settings").set(auth).send({ alertEmailTo: "nope" }).expect(400);
    await request(app).put("/api/v1/settings").set(auth).send({}).expect(400);
  });
});
