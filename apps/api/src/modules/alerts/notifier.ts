import nodemailer from "nodemailer";
import type { Env } from "../../config/env";
import type { AlertRecord } from "./repository";

/**
 * Notificador de alertas (BR-25). Se llama una sola vez cuando una alerta se
 * activa; si falla lanza y quien lo llama registra el fallo sin bloquear la
 * operación (la alerta queda con `emailSent: false`).
 */
export interface AlertNotifier {
  send(message: AlertEmail): Promise<void>;
}

export interface AlertEmail {
  /** Destinatario configurado (`settings.alertEmailTo`, BR-25). */
  to: string;
  /** Una alerta, o varias en un solo correo resumen (evaluación masiva). */
  alerts: readonly AlertRecord[];
}

/** SMTP sin configurar: no hay a quién entregar el correo. */
export class SmtpNotConfiguredError extends Error {
  constructor() {
    super("SMTP sin configurar.");
    this.name = "SmtpNotConfiguredError";
  }
}

/** Notificador nulo: no envía nada; el fallo se registra en el log al llamarlo. */
export function createNullNotifier(): AlertNotifier {
  return {
    async send() {
      throw new SmtpNotConfiguredError();
    },
  };
}

const SUBJECT_PREFIX: Record<AlertRecord["type"], string> = {
  MARGEN_BAJO: "Margen bajo",
  STOCK_BAJO: "Stock bajo",
};

/** Asunto y cuerpo en texto plano; sin datos sensibles más allá de las alertas. */
export function composeAlertEmail(alerts: readonly AlertRecord[]): {
  subject: string;
  text: string;
} {
  const [first] = alerts;
  if (first !== undefined && alerts.length === 1) {
    return {
      subject: `[Costeo] ${SUBJECT_PREFIX[first.type]}: ${first.targetName}`,
      text: `${first.message}\n\nActivada el ${first.triggeredAt.toISOString()}.\nRevísala en el centro de alertas de la aplicación.\n`,
    };
  }
  const lines = alerts.map((alert) => `- ${alert.message}`).join("\n");
  return {
    subject: `[Costeo] ${alerts.length} alertas nuevas`,
    text: `Se activaron ${alerts.length} alertas:\n\n${lines}\n\nRevísalas en el centro de alertas de la aplicación.\n`,
  };
}

/** Tiempos de espera cortos: el envío es en segundo plano, pero no debe quedar colgado. */
const SMTP_TIMEOUT_MS = 3_000;

/**
 * Notificador SMTP con Nodemailer. Stalwart usa SMTPS 465 (`SMTP_SECURE=true`);
 * Mailpit, 1025 sin TLS ni credenciales. Con `SMTP_USER` vacío no se autentica.
 * Si `SMTP_HOST` falta, devuelve el notificador nulo.
 */
export function createSmtpNotifier(smtp: Env["smtp"]): AlertNotifier {
  if (smtp.host.trim() === "") return createNullNotifier();
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    ...(smtp.user === "" ? {} : { auth: { user: smtp.user, pass: smtp.pass } }),
    ...(smtp.tlsInsecure ? { tls: { rejectUnauthorized: false } } : {}),
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
  return {
    async send({ to, alerts }) {
      const { subject, text } = composeAlertEmail(alerts);
      await transport.sendMail({ from: smtp.from, to, subject, text });
    },
  };
}
