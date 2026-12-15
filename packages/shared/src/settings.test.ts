import { describe, expect, it } from "vitest";
import { loginSchema, settingsUpdateSchema, userCreateSchema, userUpdateSchema } from "./index";

describe("settingsUpdateSchema", () => {
  it.each(["0", "0.00", "30", "99.99", "5.5"])("BR-18 acepta margen mínimo %s", (valor) => {
    expect(settingsUpdateSchema.safeParse({ minMarginPct: valor }).success).toBe(true);
  });

  it.each(["100", "100.00", "150", "-1", "abc", "30.001", ""])(
    "BR-18 rechaza margen mínimo %s",
    (valor) => {
      expect(settingsUpdateSchema.safeParse({ minMarginPct: valor }).success).toBe(false);
    },
  );

  it("BR-02 rechaza porcentajes como number", () => {
    expect(settingsUpdateSchema.safeParse({ minMarginPct: 30 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ cssPct: 13.25 }).success).toBe(false);
  });

  it("BR-29 y BR-34 aceptan 0 a 100 y rechazan fuera de rango", () => {
    expect(
      settingsUpdateSchema.safeParse({
        cssPct: "13.25",
        eduInsurancePct: "1.50",
        occupationalRiskPct: "2.10",
        taxRatePct: "100",
        sellsAlcohol: true,
      }).success,
    ).toBe(true);
    expect(settingsUpdateSchema.safeParse({ taxRatePct: "100.01" }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ cssPct: "101" }).success).toBe(false);
  });

  it("exige al menos un campo y rechaza campos desconocidos y correo inválido", () => {
    expect(settingsUpdateSchema.safeParse({}).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ otro: 1 }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ alertEmailTo: "no-es-correo" }).success).toBe(false);
  });
});

describe("esquemas de usuarios", () => {
  it("normaliza el correo a minúsculas", () => {
    expect(loginSchema.parse({ email: " Admin@Demo.Local ", password: "x" }).email).toBe(
      "admin@demo.local",
    );
  });

  it("BR-41 un usuario tiene un solo rol válido y contraseña de 8+ caracteres", () => {
    const base = { email: "a@demo.local", fullName: "Ana", password: "Clave12345" };
    expect(userCreateSchema.safeParse({ ...base, role: "RRHH" }).success).toBe(true);
    expect(userCreateSchema.safeParse({ ...base, role: "GERENTE" }).success).toBe(false);
    expect(userCreateSchema.safeParse({ ...base, role: "RRHH", password: "corta" }).success).toBe(
      false,
    );
  });

  it("la edición exige un campo y no admite passwordHash", () => {
    expect(userUpdateSchema.safeParse({}).success).toBe(false);
    expect(userUpdateSchema.safeParse({ passwordHash: "x" }).success).toBe(false);
    expect(userUpdateSchema.safeParse({ active: false }).success).toBe(true);
  });
});

describe("correo de alertas", () => {
  it("recorta espacios y rechaza más de 254 caracteres", () => {
    expect(settingsUpdateSchema.parse({ alertEmailTo: " dueno@demo.local " }).alertEmailTo).toBe(
      "dueno@demo.local",
    );
    expect(
      settingsUpdateSchema.safeParse({ alertEmailTo: `${"a".repeat(250)}@demo.local` }).success,
    ).toBe(false);
  });
});
