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
  alert: AlertRecord;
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

/** Asunto y cuerpo en texto plano; sin datos sensibles más allá de la alerta. */
export function composeAlertEmail(alert: AlertRecord): { subject: string; text: string } {
  return {
    subject: `[Costeo] ${SUBJECT_PREFIX[alert.type]}: ${alert.targetName}`,
    text: `${alert.message}\n\nActivada el ${alert.triggeredAt.toISOString()}.\nRevísala en el centro de alertas de la aplicación.\n`,
  };
}

/** Los tiempos de espera evitan que un SMTP caído retrase la respuesta de la operación. */
const SMTP_TIMEOUT_MS = 8_000;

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
    async send({ to, alert }) {
      const { subject, text } = composeAlertEmail(alert);
      await transport.sendMail({ from: smtp.from, to, subject, text });
    },
  };
}
