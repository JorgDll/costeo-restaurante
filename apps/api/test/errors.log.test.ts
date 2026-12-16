import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CostingError } from "../src/domain/costing/errors";
import { describeErrorForLog, errorHandler } from "../src/middleware/errors";

describe("BR-44: los logs no filtran datos sensibles", () => {
  afterEach(() => vi.restoreAllMocks());

  it("un error con passwordHash en el mensaje y en meta no aparece en el log ni en la respuesta", async () => {
    const espiado = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = express();
    app.get("/boom", () => {
      throw Object.assign(new Error("Invalid create() passwordHash: $argon2id$v=19$SECRETO"), {
        name: "PrismaClientKnownRequestError",
        code: "P2002",
        meta: { passwordHash: "$argon2id$v=19$SECRETO" },
      });
    });
    app.use(errorHandler);
    const res = await request(app).get("/boom").expect(500);
    expect(JSON.stringify(res.body)).not.toContain("SECRETO");
    const registrado = JSON.stringify(espiado.mock.calls);
    expect(registrado).not.toContain("SECRETO");
    expect(registrado).not.toContain("passwordHash");
    expect(registrado).toContain("PrismaClientKnownRequestError");
    expect(registrado).toContain("P2002");
  });

  it("describeErrorForLog tolera valores que no son Error", () => {
    expect(describeErrorForLog("texto")).toEqual({ name: "string" });
    expect(describeErrorForLog(null)).toEqual({ name: "object" });
    expect(describeErrorForLog({})).toEqual({ name: "Error" });
  });
});

describe("CostingError: 400 solo cuando el dato viene del cliente (refs #6)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("un CostingError de entrada responde 400 con la regla citada", async () => {
    const app = express();
    app.get("/entrada", () => {
      throw new CostingError("BR-05", "totalPrice debe ser mayor que cero", "input");
    });
    app.use(errorHandler);

    const res = await request(app).get("/entrada").expect(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0]).toEqual({
      rule: "BR-05",
      message: "totalPrice debe ser mayor que cero",
    });
  });

  it("un CostingError de datos ya guardados responde 500 sin culpar al cliente", async () => {
    const espiado = vi.spyOn(console, "error").mockImplementation(() => {});
    const app = express();
    app.get("/guardado", () => {
      // Sin origen explícito: stored (p. ej. un decimal corrupto leído de la BD).
      throw new CostingError("BR-02", "wastePct debe ser un decimal válido");
    });
    app.use(errorHandler);

    const res = await request(app).get("/guardado").expect(500);
    expect(res.body.error).toEqual({ code: "INTERNAL", message: "Error inesperado." });
    expect(espiado).toHaveBeenCalledTimes(1);
  });
});
