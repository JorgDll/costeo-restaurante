import { ROLES, roleSchema } from "@costeo/shared";
import express, { type Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp } from "../src/app";
import { parseEnv } from "../src/config/env";
import { ApiError, errorHandler } from "../src/middleware/errors";
import { fakeEnv } from "./helpers/fakeEnv";

// La app se arma con un entorno ficticio: esta prueba no necesita base de datos.
const app = createApp(parseEnv(fakeEnv()));

describe("GET /api/v1/health", () => {
  it("responde 200 con { status: 'ok' } y JSON (docs/API.md)", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["content-type"]).toMatch(/json/);
  });
});

describe("middleware de la app (helmet y CORS)", () => {
  it("helmet pone las cabeceras de seguridad por defecto (refs #1)", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["strict-transport-security"]).toContain("max-age=");
  });

  it("CORS solo refleja los orígenes de CORS_ORIGIN (refs #1)", async () => {
    const permitida = await request(app)
      .get("/api/v1/health")
      .set("Origin", "http://localhost:5173");
    expect(permitida.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const ajena = await request(app).get("/api/v1/health").set("Origin", "http://malo.example");
    expect(ajena.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("paquete compartido @costeo/shared en runtime (refs #1)", () => {
  it("expone los roles montados en app.locals (BR-41)", () => {
    expect(app.locals.roles).toEqual(ROLES);
  });
});

describe("formato de errores de docs/API.md", () => {
  it("una ruta desconocida responde 404 con error.code NOT_FOUND", async () => {
    const response = await request(app).get("/api/v1/esta-ruta-no-existe").expect(404);
    expect(response.body.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("un ApiError responde con su estado, código y detalles", async () => {
    const appConError: Express = express();
    appConError.get("/api/v1/fallo", () => {
      throw new ApiError(422, "BUSINESS_RULE", "Viola una regla de negocio.", [
        { rule: "BR-36", message: "El plato está inactivo" },
      ]);
    });
    appConError.use(errorHandler);
    const response = await request(appConError).get("/api/v1/fallo").expect(422);
    expect(response.body.error).toMatchObject({
      code: "BUSINESS_RULE",
      details: [{ rule: "BR-36" }],
    });
  });

  it("un error no controlado responde 500 con error.code INTERNAL y sin detalles internos", async () => {
    const appConError: Express = express();
    appConError.get("/api/v1/boom", () => {
      throw new Error("explotó con detalles internos");
    });
    appConError.use(errorHandler);
    const response = await request(appConError).get("/api/v1/boom").expect(500);
    expect(response.body.error).toMatchObject({ code: "INTERNAL", message: "Error inesperado." });
    expect(JSON.stringify(response.body)).not.toContain("explotó");
  });

  it("un JSON mal formado responde 400 VALIDATION_ERROR, no 500 (refs #1)", async () => {
    const espiado = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send("{malo");
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Hay datos inválidos en la solicitud.",
    });
    expect(espiado).not.toHaveBeenCalled(); // No se registra como "no controlado".
    espiado.mockRestore();
  });

  it("un payload demasiado grande responde 413 VALIDATION_ERROR (refs #1)", async () => {
    const response = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send(`{"dato":"${"x".repeat(200_000)}"}`);
    expect(response.status).toBe(413);
    expect(response.body.error).toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("una falla de validación Zod responde 400 con detalles por campo (docs/API.md)", async () => {
    const appConZod: Express = express();
    appConZod.use(express.json());
    appConZod.post("/api/v1/rol", () => {
      const parsed = z.object({ rol: roleSchema }).safeParse({ rol: "NO_EXISTE" });
      if (!parsed.success) {
        throw parsed.error;
      }
    });
    appConZod.use(errorHandler);
    const response = await request(appConZod).post("/api/v1/rol").send({ rol: "NO_EXISTE" });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Hay datos inválidos en la solicitud.",
    });
    expect(response.body.error.details[0]).toMatchObject({ path: "rol" });
  });
});
