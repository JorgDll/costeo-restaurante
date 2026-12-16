import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { parseEnv } from "../src/config/env";
import {
  composeAlertEmail,
  createNullNotifier,
  createSmtpNotifier,
  SmtpNotConfiguredError,
} from "../src/modules/alerts/notifier";
import type { AlertRecord } from "../src/modules/alerts/repository";
import { fakeEnv } from "./helpers/fakeEnv";

/** Notificador SMTP (BR-25): configuración por variables de entorno y correo de la alerta. */

const alert: AlertRecord = {
  id: "a1",
  type: "STOCK_BAJO",
  status: "ACTIVA",
  ingredientId: "i1",
  dishId: null,
  targetName: "Camarón",
  message: "El stock de «Camarón» es 500.000 g, igual o por debajo del mínimo de 500.000 g.",
  observedValue: "500",
  threshold: "500",
  triggeredAt: new Date("2026-12-10T15:00:00.000Z"),
  resolvedAt: null,
  emailSent: false,
};

const smtpOf = (overrides: Record<string, string | undefined> = {}) =>
  parseEnv(fakeEnv(overrides)).smtp;

beforeEach(() => {
  sendMail.mockReset();
  createTransport.mockClear();
});

describe("composeAlertEmail", () => {
  it("BR-25 el asunto nombra el tipo y el objeto y el cuerpo trae el mensaje", () => {
    const { subject, text } = composeAlertEmail([alert]);
    expect(subject).toBe("[Costeo] Stock bajo: Camarón");
    expect(text).toContain(alert.message);
    expect(text).toContain("2026-12-10T15:00:00.000Z");
    expect(composeAlertEmail([{ ...alert, type: "MARGEN_BAJO" }]).subject).toContain("Margen bajo");
  });
});

describe("composeAlertEmail (resumen)", () => {
  it("BR-25 varias alertas van en un solo correo con el conteo y cada mensaje", () => {
    const { subject, text } = composeAlertEmail([
      alert,
      { ...alert, id: "a2", targetName: "Pulpo", message: "El stock de «Pulpo» bajó." },
    ]);
    expect(subject).toBe("[Costeo] 2 alertas nuevas");
    expect(text).toContain(alert.message);
    expect(text).toContain("«Pulpo»");
  });
});

describe("createSmtpNotifier", () => {
  it("BR-25 envía con el remitente y el destino configurados, sin autenticación si no hay usuario", async () => {
    const notifier = createSmtpNotifier(smtpOf());
    await notifier.send({ to: "admin@demo.local", alerts: [alert] });

    expect(createTransport).toHaveBeenCalledTimes(1);
    const options = (createTransport.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect(options).toMatchObject({ host: "localhost", port: 1025, secure: false });
    expect(options).not.toHaveProperty("auth");
    // Tiempos de espera cortos: el envío no debe quedar colgado.
    expect(options).toMatchObject({
      connectionTimeout: 3000,
      greetingTimeout: 3000,
      socketTimeout: 3000,
    });
    expect(options).not.toHaveProperty("tls");
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Costeo Dev <alertas@demo.local>",
        to: "admin@demo.local",
        subject: "[Costeo] Stock bajo: Camarón",
      }),
    );
  });

  it("BR-25 con Stalwart usa SMTPS, credenciales y puede relajar la verificación del certificado", async () => {
    const smtp = smtpOf({
      SMTP_HOST: "stalwart",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "alertas@demo.local",
      SMTP_PASS: "clave-ficticia",
      SMTP_TLS_INSECURE: "true",
    });
    await createSmtpNotifier(smtp).send({ to: "admin@demo.local", alerts: [alert] });
    const options = (createTransport.mock.calls as unknown as [Record<string, unknown>][])[0]?.[0];
    expect(options).toMatchObject({
      host: "stalwart",
      port: 465,
      secure: true,
      auth: { user: "alertas@demo.local", pass: "clave-ficticia" },
      tls: { rejectUnauthorized: false },
    });
  });

  it("BR-25 si el servidor rechaza el correo, el error sube para que se registre", async () => {
    sendMail.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    await expect(
      createSmtpNotifier(smtpOf()).send({ to: "admin@demo.local", alerts: [alert] }),
    ).rejects.toThrow("ECONNREFUSED");
  });

  it("BR-25 sin SMTP_HOST el notificador es nulo y no abre ninguna conexión", async () => {
    const notifier = createSmtpNotifier({ ...smtpOf(), host: " " });
    expect(createTransport).not.toHaveBeenCalled();
    await expect(notifier.send({ to: "admin@demo.local", alerts: [alert] })).rejects.toBeInstanceOf(
      SmtpNotConfiguredError,
    );
  });
});

describe("createNullNotifier", () => {
  it("BR-25 falla siempre con SmtpNotConfiguredError", async () => {
    await expect(
      createNullNotifier().send({ to: "admin@demo.local", alerts: [alert] }),
    ).rejects.toMatchObject({ name: "SmtpNotConfiguredError" });
  });
});
