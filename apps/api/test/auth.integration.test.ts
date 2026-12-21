import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  ensureAuthIndexes,
  type VerificationEmailOutboxDocument,
  type VerificationTokenDocument,
} from "../src/auth/collections.js";
import { decryptSecret, hashToken } from "../src/auth/crypto.js";
import { dispatchVerificationEmailOnce } from "../src/auth/outbox.js";
import { createAuthRouter } from "../src/auth/router.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const ENCRYPTION_KEY = Buffer.alloc(32, 7);
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_auth_test_${randomUUID().replace(/-/g, "")}`;

describe("Phase 1 authentication", () => {
  let client: MongoClient | undefined;
  let db: ReturnType<MongoClient["db"]> | undefined;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    app = createApp(
      createAuthRouter(db, {
        encryptionKey: ENCRYPTION_KEY,
        webOrigin: WEB_ORIGIN,
        emailDeliveryConfigured: false,
      }),
      WEB_ORIGIN,
    );
  });

  afterAll(async () => {
    if (client) {
      await client.db(TEST_DATABASE).dropDatabase();
      await client.close();
    }
  });

  it("registers privately, verifies email, and revokes a CSRF-protected session", async () => {
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", WEB_ORIGIN)
      .send({
        name: "Test User",
        email: "  Alice@Example.test ",
        password: "A secure password 123",
      });

    expect(registration.status).toBe(201);
    expect(registration.body.data.emailDeliveryConfigured).toBe(false);
    expect(registration.body.message).not.toContain("sent");
    const users = db!.collection("users");
    const user = await users.findOne({ email: "alice@example.test" });
    expect(user).not.toBeNull();
    expect(user?.passwordHash).not.toBe("A secure password 123");
    expect(registration.body.data).not.toHaveProperty("token");

    const duplicateRegistration = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", WEB_ORIGIN)
      .send({
        name: "Another Name",
        email: "alice@example.test",
        password: "A secure password 456",
      });
    expect(duplicateRegistration.status).toBe(201);
    expect(await users.countDocuments({ email: "alice@example.test" })).toBe(1);

    const unverifiedLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({ email: "alice@example.test", password: "A secure password 123" });
    expect(unverifiedLogin.status).toBe(401);

    const outbox =
      db!.collection<VerificationEmailOutboxDocument>("outbox_events");
    const event = await outbox.findOne({ type: "verification_email" });
    expect(event?.payload?.token).toBeDefined();
    const verificationToken = decryptSecret(
      event!.payload!.token,
      ENCRYPTION_KEY,
    );
    let deliveredText = "";
    const dispatchResult = await dispatchVerificationEmailOnce(
      db!,
      ENCRYPTION_KEY,
      WEB_ORIGIN,
      async (email) => {
        deliveredText = email.text;
      },
    );
    expect(dispatchResult).toBe("sent");
    expect(deliveredText).toContain(verificationToken);
    expect(deliveredText).toContain(
      `${WEB_ORIGIN}/?token=${verificationToken}`,
    );
    const sentEvent = await outbox.findOne({ _id: event!._id });
    expect(sentEvent?.status).toBe("sent");
    expect(sentEvent?.payload).toBeUndefined();
    expect(sentEvent?.recipient).toBeUndefined();

    const verification = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", WEB_ORIGIN)
      .send({ token: verificationToken });
    expect(verification.status).toBe(200);
    expect(verification.body.data.emailVerified).toBe(true);

    const reusedVerification = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", WEB_ORIGIN)
      .send({ token: verificationToken });
    expect(reusedVerification.status).toBe(400);
    expect(reusedVerification.body.error.code).toBe(
      "INVALID_OR_EXPIRED_VERIFICATION_TOKEN",
    );

    const login = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({ email: "alice@example.test", password: "A secure password 123" });
    expect(login.status).toBe(200);
    const setCookieHeader = login.headers["set-cookie"]?.[0];
    if (!setCookieHeader) {
      throw new Error("Login response did not set a session cookie.");
    }
    expect(setCookieHeader).toContain("__Host-bugtrack.sid=");
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("Secure");
    expect(setCookieHeader).toContain("SameSite=Lax");
    expect(setCookieHeader).toContain("Path=/");
    const sessionCookie = setCookieHeader.split(";")[0];
    if (!sessionCookie) {
      throw new Error("Login response set an empty session cookie.");
    }
    const csrfToken = login.body.data.csrfToken;
    if (typeof csrfToken !== "string") {
      throw new Error("Login response did not include a CSRF token.");
    }
    expect(csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const currentUser = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", sessionCookie);
    expect(currentUser.status).toBe(200);
    expect(currentUser.body.data.user.email).toBe("alice@example.test");
    expect(
      new Date(currentUser.body.data.expiresAt).getTime(),
    ).toBeLessThanOrEqual(
      new Date(currentUser.body.data.absoluteExpiresAt).getTime(),
    );

    const rotatedLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", sessionCookie)
      .send({ email: "alice@example.test", password: "A secure password 123" });
    const rotatedCookieHeader = rotatedLogin.headers["set-cookie"]?.[0];
    if (!rotatedCookieHeader) {
      throw new Error("Reauthentication did not set a rotated session cookie.");
    }
    const rotatedCookie = rotatedCookieHeader.split(";")[0];
    if (!rotatedCookie) {
      throw new Error("Reauthentication set an empty session cookie.");
    }
    expect(rotatedCookie).not.toBe(sessionCookie);
    const rotatedCsrfToken = rotatedLogin.body.data.csrfToken;
    if (typeof rotatedCsrfToken !== "string") {
      throw new Error("Reauthentication did not include a CSRF token.");
    }

    const oldSession = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", sessionCookie);
    expect(oldSession.status).toBe(401);

    const csrfRejected = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", rotatedCookie);
    expect(csrfRejected.status).toBe(403);

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", rotatedCookie)
      .set("X-CSRF-Token", rotatedCsrfToken);
    expect(logout.status).toBe(204);

    const afterLogout = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", rotatedCookie);
    expect(afterLogout.status).toBe(401);
  });

  it("rejects foreign origins and expired verification tokens", async () => {
    const foreignOrigin = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "https://attacker.example")
      .send({
        name: "Test User",
        email: "origin@example.test",
        password: "A secure password 123",
      });
    expect(foreignOrigin.status).toBe(403);

    const expiredToken = "A".repeat(43);
    await db!
      .collection<VerificationTokenDocument>("verification_tokens")
      .insertOne({
        _id: new ObjectId(),
        userId: new ObjectId(),
        tokenHash: hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 60_000),
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

    const verification = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("Origin", WEB_ORIGIN)
      .send({ token: expiredToken });
    expect(verification.status).toBe(400);
    expect(verification.body.error.code).toBe(
      "INVALID_OR_EXPIRED_VERIFICATION_TOKEN",
    );
  });

  it("enforces idle and absolute session expiry in the API", async () => {
    const sessions = db!.collection("sessions");
    const idleLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({ email: "alice@example.test", password: "A secure password 123" });
    const idleCookieHeader = idleLogin.headers["set-cookie"]?.[0];
    if (!idleCookieHeader) {
      throw new Error("Login response did not set a session cookie.");
    }
    const idleCookie = idleCookieHeader.split(";")[0];
    if (!idleCookie) {
      throw new Error("Login response set an empty session cookie.");
    }
    const idleToken = idleCookie.slice(idleCookie.indexOf("=") + 1);
    await sessions.updateOne(
      { tokenHash: hashToken(idleToken) },
      { $set: { expiresAt: new Date(Date.now() - 1_000) } },
    );
    const idleExpired = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", idleCookie);
    expect(idleExpired.status).toBe(401);

    const absoluteLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({ email: "alice@example.test", password: "A secure password 123" });
    const absoluteCookieHeader = absoluteLogin.headers["set-cookie"]?.[0];
    if (!absoluteCookieHeader) {
      throw new Error("Login response did not set a session cookie.");
    }
    const absoluteCookie = absoluteCookieHeader.split(";")[0];
    if (!absoluteCookie) {
      throw new Error("Login response set an empty session cookie.");
    }
    const absoluteToken = absoluteCookie.slice(absoluteCookie.indexOf("=") + 1);
    await sessions.updateOne(
      { tokenHash: hashToken(absoluteToken) },
      {
        $set: {
          expiresAt: new Date(Date.now() + 60_000),
          absoluteExpiresAt: new Date(Date.now() - 1_000),
        },
      },
    );
    const absoluteExpired = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", absoluteCookie);
    expect(absoluteExpired.status).toBe(401);
  });

  it("records SMTP delivery failures for retry without persisting error details", async () => {
    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", WEB_ORIGIN)
      .send({
        name: "Retry User",
        email: "retry@example.test",
        password: "A secure password 789",
      });

    const outbox =
      db!.collection<VerificationEmailOutboxDocument>("outbox_events");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await dispatchVerificationEmailOnce(
        db!,
        ENCRYPTION_KEY,
        WEB_ORIGIN,
        async () => {
          throw new Error("SMTP credentials must not be logged");
        },
      );
      expect(result).toBe("retrying");
      const loggedOutput = errorLog.mock.calls
        .map((call) => call.map(String).join(" "))
        .join(" ");
      expect(loggedOutput).not.toContain("SMTP credentials must not be logged");
    } finally {
      errorLog.mockRestore();
    }

    const event = await outbox.findOne({
      type: "verification_email",
      status: "pending",
      recipient: "retry@example.test",
    });
    expect(event?.attempts).toBe(1);
    expect(event?.lastErrorType).toBe("Error");
    expect(event?.availableAt.getTime()).toBeGreaterThan(Date.now());
  });
});
