import { describe, expect, it } from "vitest";
import {
  createSmtpTransport,
  parseMailFrom,
  parseSmtpConfig,
  sendEmail,
} from "../src/auth/smtp.js";

describe("SMTP configuration", () => {
  it("defaults to local Mailpit at 127.0.0.1:1025 without auth", () => {
    const cfg = parseSmtpConfig({});
    expect(cfg.host).toBe("127.0.0.1");
    expect(cfg.port).toBe(1025);
    expect(cfg.secure).toBe(false);
    expect(cfg.isLoopback).toBe(true);
    const transport = createSmtpTransport(cfg);
    expect(transport).toBeDefined();
  });

  it("rejects external SMTP_HOST when not in production and ALLOW_EXTERNAL_SMTP is unset", () => {
    expect(() =>
      parseSmtpConfig({
        NODE_ENV: "development",
        SMTP_HOST: "smtp-relay.brevo.com",
        SMTP_USER: "user",
        SMTP_PASSWORD: "secret",
      }),
    ).toThrow(/ALLOW_EXTERNAL_SMTP/);
  });

  it("rejects external SMTP_HOST without SMTP_USER and SMTP_PASSWORD", () => {
    expect(() =>
      parseSmtpConfig({
        NODE_ENV: "production",
        SMTP_HOST: "smtp-relay.brevo.com",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
      }),
    ).toThrow(/SMTP_USER and SMTP_PASSWORD/);
  });

  it("accepts external SMTP (Brevo port 587 STARTTLS) in production", () => {
    const cfg = parseSmtpConfig({
      NODE_ENV: "production",
      SMTP_HOST: "smtp-relay.brevo.com",
      SMTP_PORT: "587",
      SMTP_SECURE: "false",
      SMTP_USER: "brevo-user",
      SMTP_PASSWORD: "brevo-password",
      MAIL_FROM: "BugTrack <noreply@example.com>",
    });
    expect(cfg.isLoopback).toBe(false);
    expect(cfg.port).toBe(587);
    expect(cfg.secure).toBe(false);
    const transport = createSmtpTransport(cfg);
    expect(transport).toBeDefined();
  });

  it("parses MAIL_FROM with and without display name", () => {
    expect(parseMailFrom("BugTrack <sender@example.com>")).toEqual({
      name: "BugTrack",
      email: "sender@example.com",
    });
    expect(parseMailFrom("sender@example.com")).toEqual({
      email: "sender@example.com",
    });
  });

  it("sends email via Brevo HTTP API and handles 401, 429, 500, and timeout", async () => {
    const origFetch = globalThis.fetch;
    try {
      // 1. 201 Created
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ messageId: "<abc>" }), { status: 201 })) as typeof fetch;
      await expect(
        sendEmail(
          { to: "u@example.com", subject: "Verify", text: "Hello", html: "<p>Hello</p>" },
          undefined,
          {
            EMAIL_PROVIDER: "brevo",
            BREVO_API_KEY: "test-brevo-key",
            MAIL_FROM: "BugTrack <noreply@example.com>",
          },
        ),
      ).resolves.toBeUndefined();

      // 2. 400 with Brevo error body (sanitized), plus 401, 429, 500
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            code: "invalid_parameter",
            message: "Sender user@example.com is not verified at https://app.brevo.com/senders",
          }),
          { status: 400 },
        )) as typeof fetch;
      await expect(
        sendEmail(
          { to: "u@example.com", subject: "Verify", text: "Hello" },
          undefined,
          { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "test-brevo-key" },
        ),
      ).rejects.toThrow(
        /BREVO_HTTP_400|Brevo API returned HTTP 400 \(invalid_parameter\): Sender \[redacted-email\] is not verified at \[redacted-url\]/,
      );

      for (const status of [401, 429, 500]) {
        globalThis.fetch = (async () =>
          new Response("not-json", { status })) as typeof fetch;
        await expect(
          sendEmail(
            { to: "u@example.com", subject: "Verify", text: "Hello" },
            undefined,
            { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "test-brevo-key" },
          ),
        ).rejects.toMatchObject({ code: `BREVO_HTTP_${status}` });
      }

      // 3. Timeout
      globalThis.fetch = (async () => {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }) as typeof fetch;
      await expect(
        sendEmail(
          { to: "u@example.com", subject: "Verify", text: "Hello" },
          undefined,
          { EMAIL_PROVIDER: "brevo", BREVO_API_KEY: "test-brevo-key" },
        ),
      ).rejects.toThrow(/timeout/i);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
