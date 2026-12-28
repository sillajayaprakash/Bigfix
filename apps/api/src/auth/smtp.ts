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

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string | undefined;
}

export function parseMailFrom(mailFrom: string): { name?: string | undefined; email: string } {
  const trimmed = mailFrom.trim();
  const match = /^(.+?)\s*<([^<>@\s]+@[^<>@\s]+)>$/.exec(trimmed);
  if (match && match[2]) {
    const name = match[1]?.trim().replace(/^["']|["']$/g, "");
    return { ...(name ? { name } : {}), email: match[2].trim() };
  }
  return { email: trimmed };
}

export async function sendEmailViaBrevo(
  email: EmailMessage,
  apiKey: string,
  mailFrom: string,
): Promise<void> {
  const sender = parseMailFrom(mailFrom);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: email.text,
      ...(email.html ? { htmlContent: email.html } : {}),
    }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as
      | { code?: unknown; message?: unknown }
      | null;
    const brevoCode = typeof body?.code === "string" ? body.code.trim().slice(0, 64) : "";
    const rawMsg = typeof body?.message === "string" ? body.message.trim() : "";
    const sanitizedMsg = rawMsg
      .replace(/https?:\/\/\S+/gi, "[redacted-url]")
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
      .slice(0, 200);
    const detail = [brevoCode ? `(${brevoCode})` : "", sanitizedMsg].filter(Boolean).join(": ");
    const err = new Error(
      `Brevo API returned HTTP ${res.status}${detail ? ` ${detail}` : ""}`,
    ) as Error & { code: string };
    err.code = `BREVO_HTTP_${res.status}`;
    throw err;
  }
}

export async function sendEmail(
  email: EmailMessage,
  smtpFallback?: {
    host: string;
    port: number;
    secure: boolean;
    user?: string | undefined;
    password?: string | undefined;
    from: string;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  if (env.EMAIL_PROVIDER?.trim().toLowerCase() === "brevo") {
    const apiKey = env.BREVO_API_KEY?.trim();
    if (!apiKey) {
      const err = new Error("EMAIL_PROVIDER=brevo requires BREVO_API_KEY.") as Error & {
        code: string;
      };
      err.code = "BREVO_MISSING_KEY";
      throw err;
    }
    const mailFrom = env.MAIL_FROM?.trim() || smtpFallback?.from || "BugTrack <no-reply@localhost>";
    await sendEmailViaBrevo(email, apiKey, mailFrom);
    return;
  }

  if (!smtpFallback) {
    throw new Error("SMTP configuration is missing.");
  }
  const transport = createSmtpTransport({
    host: smtpFallback.host,
    port: smtpFallback.port,
    secure: smtpFallback.secure,
    user: smtpFallback.user,
    password: smtpFallback.password,
    from: smtpFallback.from,
    isLoopback: isLoopbackSmtpHost(smtpFallback.host),
  });
  await transport.sendMail({
    from: smtpFallback.from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    ...(email.html ? { html: email.html } : {}),
  });
}
