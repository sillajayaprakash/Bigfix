import { describe, expect, it } from "vitest";
import { createSmtpTransport, parseSmtpConfig } from "../src/auth/smtp.js";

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
});
