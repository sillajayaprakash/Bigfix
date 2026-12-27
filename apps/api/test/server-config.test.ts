import { describe, expect, it } from "vitest";
import { resolveServerListenConfig } from "../src/server.js";

describe("resolveServerListenConfig", () => {
  it("defaults to 127.0.0.1:4000 in development", () => {
    expect(resolveServerListenConfig({ NODE_ENV: "development" })).toEqual({
      port: 4000,
      host: "127.0.0.1",
    });
  });

  it("prefers API_PORT in development", () => {
    expect(
      resolveServerListenConfig({ NODE_ENV: "development", API_PORT: "4100", PORT: "9999" }),
    ).toEqual({
      port: 4100,
      host: "127.0.0.1",
    });
  });

  it("prefers PORT and binds to 0.0.0.0 in production", () => {
    expect(
      resolveServerListenConfig({ NODE_ENV: "production", PORT: "10000", API_PORT: "4000" }),
    ).toEqual({
      port: 10000,
      host: "0.0.0.0",
    });
  });

  it("throws on invalid port", () => {
    expect(() =>
      resolveServerListenConfig({ NODE_ENV: "production", PORT: "not-a-port" }),
    ).toThrow(/1 through 65535/);
  });
});
