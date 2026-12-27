import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createApp } from "../src/app.js";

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
});
