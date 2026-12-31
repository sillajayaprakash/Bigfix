import express from "express";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createApp } from "../src/app.js";
import { createAllowedOrigin } from "../src/auth/middleware.js";

describe("API scaffold", () => {
  it("reports liveness", async () => {
    const response = await request(app).get("/health/live");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("enables trust proxy = 1 only in production", () => {
    const prev = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";
      expect(createApp().get("trust proxy")).toBe(false);

      process.env.NODE_ENV = "production";
      expect(createApp().get("trust proxy")).toBe(1);
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prev;
      }
    }
  });

  it("sets SameSite=None; Secure; HttpOnly on session cookie in production", async () => {
    const { setSessionCookie } = await import("../src/auth/middleware.js");
    const prev = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      const headers: Record<string, string | string[]> = {};
      const mockRes = {
        cookie(name: string, val: string, opts: { sameSite?: string; secure?: boolean; httpOnly?: boolean }) {
          headers["set-cookie"] = `${name}=${val}; SameSite=${opts.sameSite}; ${opts.secure ? "Secure; " : ""}${opts.httpOnly ? "HttpOnly" : ""}`;
        },
      };
      setSessionCookie(mockRes as never, "tok", new Date(Date.now() + 60_000));
      expect(headers["set-cookie"]).toContain("SameSite=none");
      expect(headers["set-cookie"]).toContain("Secure");
      expect(headers["set-cookie"]).toContain("HttpOnly");
    } finally {
      if (prev === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prev;
      }
    }
  });
});

describe("createAllowedOrigin", () => {
  const testApp = express();
  testApp.use(createAllowedOrigin("https://bugtrack-web.vercel.app"));
  testApp.get("/ping", (_req, res) => res.json({ ok: true }));
  testApp.post("/ping", (_req, res) => res.json({ ok: true }));

  it("allows GET when Origin and Referer are absent (same-origin proxy)", async () => {
    const res = await request(testApp).get("/ping");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("rejects mismatched Origin with 403", async () => {
    const res = await request(testApp)
      .get("/ping")
      .set("Origin", "https://evil.example.com");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("allows matching Referer when Origin is absent and rejects mismatched/malformed Referer", async () => {
    const okRes = await request(testApp)
      .post("/ping")
      .set("Referer", "https://bugtrack-web.vercel.app/issues");
    expect(okRes.status).toBe(200);

    const badRes = await request(testApp)
      .post("/ping")
      .set("Referer", "https://evil.example.com/phish");
    expect(badRes.status).toBe(403);

    const malformedRes = await request(testApp)
      .post("/ping")
      .set("Referer", "not-a-valid-url");
    expect(malformedRes.status).toBe(403);
  });

  it("rejects POST when both Origin and Referer are absent", async () => {
    const res = await request(testApp).post("/ping");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });
});
