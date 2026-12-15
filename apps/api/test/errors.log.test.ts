import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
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
