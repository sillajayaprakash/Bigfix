import nodemailer, { type Transporter } from "nodemailer";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string | undefined;
  password?: string | undefined;
  from: string;
  isLoopback: boolean;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function isLoopbackSmtpHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

export function parseSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpConfig {
  const host = env.SMTP_HOST?.trim() || "127.0.0.1";
  const isLoopback = isLoopbackSmtpHost(host);
  const allowExternal =
    env.NODE_ENV === "production" || env.ALLOW_EXTERNAL_SMTP?.trim().toLowerCase() === "true";

  if (!isLoopback && !allowExternal) {
    throw new Error(
      "External SMTP_HOST requires NODE_ENV=production or ALLOW_EXTERNAL_SMTP=true.",
    );
  }

  const port = Number.parseInt(env.SMTP_PORT?.trim() || (isLoopback ? "1025" : "587"), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid TCP port (1-65535).");
  }

  const secure = env.SMTP_SECURE?.trim().toLowerCase() === "true";
  const user = env.SMTP_USER?.trim() || undefined;
  const password = env.SMTP_PASSWORD?.trim() || undefined;

  if (!isLoopback && (!user || !password)) {
    throw new Error("External SMTP requires SMTP_USER and SMTP_PASSWORD.");
  }

  const from = env.MAIL_FROM?.trim() || "BugTrack <no-reply@localhost>";

  return { host, port, secure, user, password, from, isLoopback };
}

export function createSmtpTransport(smtp: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: !smtp.isLoopback && !smtp.secure,
    ...(smtp.user && smtp.password
      ? { auth: { user: smtp.user, pass: smtp.password } }
      : {}),
  });
}
