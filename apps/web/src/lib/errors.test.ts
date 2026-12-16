import { describe, expect, it } from "vitest";
import { ApiRequestError } from "./api";
import { cleanRuleMessage, describeError, fieldErrors, isStatus, splitFieldErrors } from "./errors";

function apiError(status: number, message: string, details?: ApiRequestError["details"]) {
  return new ApiRequestError("CODE", message, status, details);
}

describe("errores de la API en lenguaje llano", () => {
  it("traduce red, permisos, 404 y 5xx", () => {
    expect(describeError(apiError(0, "x"))).toMatch(/No pudimos conectar/);
    expect(describeError(apiError(403, "x"))).toBe("Tu rol no tiene permiso para hacer esto.");
    expect(describeError(apiError(404, "x"))).toMatch(/Ya no existe/);
    expect(describeError(apiError(503, "x"))).toMatch(/El servidor tuvo un problema/);
    expect(describeError(new Error("x"))).toBe("Algo salió mal. Inténtalo otra vez.");
  });

  it("BR-12: respeta el mensaje de negocio pero quita la cita de la regla", () => {
    const error = apiError(
      422,
      "Un plato sin ingredientes no puede activarse para la venta (BR-12).",
    );
    expect(describeError(error)).toBe(
      "Un plato sin ingredientes no puede activarse para la venta.",
    );
    expect(cleanRuleMessage("Sin cita.")).toBe("Sin cita.");
  });

  it("un 400 con regla usa el mensaje de la regla", () => {
    const error = apiError(400, "Hay datos inválidos.", [
      { rule: "BR-16", message: "El precio debe ser mayor que 0 (BR-16)." },
    ]);
    expect(describeError(error)).toBe("El precio debe ser mayor que 0.");
  });

  it("fieldErrors toma el primer mensaje de cada campo", () => {
    const error = apiError(400, "Hay datos inválidos.", [
      { path: "name", message: "Obligatorio." },
      { path: "name", message: "Otro." },
      { path: "salePrice", message: "Mayor que 0 (BR-16)." },
    ]);
    expect(fieldErrors(error)).toEqual({ name: "Obligatorio.", salePrice: "Mayor que 0." });
    expect(fieldErrors(new Error("x"))).toEqual({});
  });

  it("splitFieldErrors no pierde los errores de campos que el formulario no muestra", () => {
    const error = apiError(400, "Hay datos inválidos.", [
      { path: "name", message: "Obligatorio." },
      { path: "defaultPurchaseUnit", message: "No es de la familia de la unidad base." },
    ]);
    const { byField, rest } = splitFieldErrors(error, { name: "name" });
    expect(byField).toEqual({ name: "Obligatorio." });
    expect(rest).toBe("No es de la familia de la unidad base.");
  });

  it("splitFieldErrors sin detalles devuelve el mensaje general", () => {
    const { byField, rest } = splitFieldErrors(apiError(500, "x"), { name: "name" });
    expect(byField).toEqual({});
    expect(rest).toMatch(/El servidor tuvo un problema/);
  });

  it("splitFieldErrors ignora rutas que coinciden con propiedades del prototipo", () => {
    const error = apiError(400, "x", [{ path: "constructor", message: "Raro." }]);
    expect(splitFieldErrors(error, { name: "name" }).rest).toBe("Raro.");
  });

  it("isStatus distingue el estado", () => {
    expect(isStatus(apiError(409, "x"), 409)).toBe(true);
    expect(isStatus(apiError(409, "x"), 422)).toBe(false);
    expect(isStatus(new Error("x"), 409)).toBe(false);
  });
});
