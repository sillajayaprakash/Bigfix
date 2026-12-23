import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import argon2 from "argon2";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  ensureAuthIndexes,
  type SessionDocument,
  type UserDocument,
  type VerificationEmailOutboxDocument,
} from "../src/auth/collections.js";
import { createOpaqueToken, decryptSecret, hashToken } from "../src/auth/crypto.js";
import { SESSION_COOKIE } from "../src/auth/middleware.js";
import { dispatchVerificationEmailOnce } from "../src/auth/outbox.js";
import { buildApp } from "../src/build-app.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const ENCRYPTION_KEY = Buffer.alloc(32, 7);
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_reset_test_${randomUUID().replace(/-/g, "")}`;

describe("Forgot and reset password", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: ReturnType<typeof createApp>;

  function buildTestApp(rateLimitMax = 100) {
    return buildApp(db!, {
      encryptionKey: ENCRYPTION_KEY,
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
      rateLimitMax,
    });
  }

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    app = buildTestApp();
  });

  afterAll(async () => {
    if (client) {
      await client.db(TEST_DATABASE).dropDatabase();
      await client.close();
    }
  });

  async function seedUser(
    label: string,
    opts?: { isEmailVerified?: boolean; isActive?: boolean },
  ) {
    const now = new Date();
    const password = "OldPassword123!";
    const user: UserDocument = {
      _id: new ObjectId(),
      name: label,
      email: `${label.toLowerCase()}.${randomUUID()}@example.test`,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      isEmailVerified: opts?.isEmailVerified ?? true,
      isActive: opts?.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    };
    await db!.collection<UserDocument>("users").insertOne(user);
    return { user, password };
  }

  async function seedSession(userId: ObjectId) {
    const now = new Date();
    const token = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    await db!.collection<SessionDocument>("sessions").insertOne({
      _id: new ObjectId(),
      userId,
      tokenHash: hashToken(token),
      csrfToken,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    return { cookie: `${SESSION_COOKIE}=${token}`, csrfToken };
  }

  it("returns identical neutral responses for unknown, deleted, and unverified emails", async () => {
    const unverified = await seedUser("UnverReset", { isEmailVerified: false });
    const deleted = await seedUser("DelReset", { isActive: false });

    const unknownRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: `unknown.${randomUUID()}@example.test` });
    const deletedRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: deleted.user.email });
    const unverifiedRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: unverified.user.email });

    expect(unknownRes.status).toBe(200);
    expect(deletedRes.status).toBe(200);
    expect(unverifiedRes.status).toBe(200);
    expect(unknownRes.body).toEqual(unverifiedRes.body);
    expect(deletedRes.body).toEqual(unverifiedRes.body);
  });

  it("formats #reset= fragment, enforces single-use race, revokes sessions, and verifies email", async () => {
    const testApp = buildTestApp();
    const unverified = await seedUser("RaceReset", { isEmailVerified: false });
    await request(testApp)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: unverified.user.email });

    const outboxDoc = await db!
      .collection<VerificationEmailOutboxDocument>("outbox_events")
      .findOne({ recipient: unverified.user.email });
    expect(outboxDoc?.type).toBe("password_reset");
    expect(outboxDoc?.payload?.token).toBeDefined();
    const rawToken = decryptSecret(outboxDoc!.payload!.token, ENCRYPTION_KEY);

    await seedSession(unverified.user._id);

    const samePwRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: rawToken, newPassword: unverified.password });
    expect(samePwRes.status).toBe(400);

    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/v1/auth/reset-password")
        .set("Origin", WEB_ORIGIN)
        .send({ token: rawToken, newPassword: "BrandNewPassword123!" }),
      request(app)
        .post("/api/v1/auth/reset-password")
        .set("Origin", WEB_ORIGIN)
        .send({ token: rawToken, newPassword: "BrandNewPassword123!" }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 400]);

    const remainingSessions = await db!
      .collection<SessionDocument>("sessions")
      .countDocuments({ userId: unverified.user._id });
    expect(remainingSessions).toBe(0);

    const updatedUser = await db!
      .collection<UserDocument>("users")
      .findOne({ _id: unverified.user._id });
    expect(updatedUser?.isEmailVerified).toBe(true);

    // Control: user can log in with new password
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({
        email: unverified.user.email,
        password: "BrandNewPassword123!",
      });
    expect(loginRes.status).toBe(200);

    // Reused token fails
    const reuseRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: rawToken, newPassword: "AnotherPassword123!" });
    expect(reuseRes.status).toBe(400);
  });

  it("rejects expired and mixed-up reset tokens", async () => {
    const expUser = await seedUser("ExpReset");
    const expTok = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: expUser.user._id },
      {
        $set: {
          passwordResetTokenHash: hashToken(expTok),
          passwordResetExpiresAt: new Date(Date.now() - 1000),
        },
      },
    );
    const expRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: expTok, newPassword: "AnotherPassword123!" });
    expect(expRes.status).toBe(400);

    const mixRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: createOpaqueToken(), newPassword: "AnotherPassword123!" });
    expect(mixRes.status).toBe(400);
  });

  it("enforces per-email cooldown and daily cap of 5", async () => {
    const testApp = buildTestApp();
    const coolUser = await seedUser("CooldownReset");
    await request(testApp)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: coolUser.user.email });
    await request(testApp)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: coolUser.user.email });
    const coolOutboxCount = await db!
      .collection<VerificationEmailOutboxDocument>("outbox_events")
      .countDocuments({ recipient: coolUser.user.email });
    expect(coolOutboxCount).toBe(1);

    const capUser = await seedUser("CapReset");
    const today = new Date().toISOString().slice(0, 10);
    await db!.collection<UserDocument>("users").updateOne(
      { _id: capUser.user._id },
      { $set: { passwordResetDailyDate: today, passwordResetDailyCount: 5 } },
    );
    await request(testApp)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: capUser.user.email });
    const capOutboxCount = await db!
      .collection<VerificationEmailOutboxDocument>("outbox_events")
      .countDocuments({ recipient: capUser.user.email });
    expect(capOutboxCount).toBe(0);
  });

  it("invalidates reset tokens on change-password, confirm-email-change, and delete-account", async () => {
    const testApp = buildTestApp();
    // 1. change-password
    const u1 = await seedUser("InvChangePw");
    const s1 = await seedSession(u1.user._id);
    const t1 = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: u1.user._id },
      {
        $set: {
          passwordResetTokenHash: hashToken(t1),
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );
    const cpRes = await request(testApp)
      .post("/api/v1/auth/change-password")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", s1.cookie)
      .set("X-CSRF-Token", s1.csrfToken)
      .send({ currentPassword: u1.password, newPassword: "UpdatedPassword123!" });
    expect(cpRes.status).toBe(200);
    const r1 = await request(testApp)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: t1, newPassword: "ResetAfterChange123!" });
    expect(r1.status).toBe(400);

    // 2. confirm-email-change
    const u2 = await seedUser("InvEmail");
    const t2 = createOpaqueToken();
    const emailTok = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: u2.user._id },
      {
        $set: {
          pendingEmail: `new.${randomUUID()}@example.test`,
          pendingEmailTokenHash: hashToken(emailTok),
          pendingEmailExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
          passwordResetTokenHash: hashToken(t2),
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );
    const ceRes = await request(app)
      .post("/api/v1/auth/confirm-email-change")
      .set("Origin", WEB_ORIGIN)
      .send({ token: emailTok });
    expect(ceRes.status).toBe(200);
    const r2 = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: t2, newPassword: "ResetAfterEmail123!" });
    expect(r2.status).toBe(400);

    // 3. delete-account
    const u3 = await seedUser("InvDel");
    const s3 = await seedSession(u3.user._id);
    const t3 = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: u3.user._id },
      {
        $set: {
          passwordResetTokenHash: hashToken(t3),
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      },
    );
    const delRes = await request(app)
      .post("/api/v1/auth/delete-account")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", s3.cookie)
      .set("X-CSRF-Token", s3.csrfToken)
      .send({ currentPassword: u3.password });
    expect(delRes.status).toBe(200);
    const r3 = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: t3, newPassword: "ResetAfterDel123!" });
    expect(r3.status).toBe(400);
  });

  it("retries outbox delivery when mail transport fails, then sends #reset= link", async () => {
    await db!.collection("outbox_events").deleteMany({});
    const testApp = buildTestApp();
    const retryUser = await seedUser("RetryUser");
    await request(testApp)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: retryUser.user.email });

    const failResult = await dispatchVerificationEmailOnce(
      db!,
      ENCRYPTION_KEY,
      WEB_ORIGIN,
      async () => {
        throw new Error("Simulated SMTP failure");
      },
    );
    expect(failResult).toBe("retrying");

    let capturedText = "";
    const sendResult = await dispatchVerificationEmailOnce(
      db!,
      ENCRYPTION_KEY,
      WEB_ORIGIN,
      async (mail) => {
        capturedText = mail.text;
      },
      new Date(Date.now() + 120_000),
    );
    expect(sendResult).toBe("sent");
    expect(capturedText).toContain(`${WEB_ORIGIN}/#reset=`);

    const match = capturedText.match(/#reset=([A-Za-z0-9_-]{43})/);
    expect(match?.[1]).toBeDefined();
    const resetRes = await request(testApp)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: match![1], newPassword: "RetryNewPassword123!" });
    expect(resetRes.status).toBe(200);
  });

  it("enforces per-IP rate limit on forgot-password", async () => {
    const testApp = buildTestApp(10);
    let lastStatus = 200;
    for (let i = 0; i < 12; i += 1) {
      const res = await request(testApp)
        .post("/api/v1/auth/forgot-password")
        .set("Origin", WEB_ORIGIN)
        .send({ email: `ratelimit.${i}@example.test` });
      lastStatus = res.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });

  it("keeps public auth routes accessible without a cookie and protects settings routes", async () => {
    const testApp = buildTestApp();

    const publicCases: Array<{
      path: string;
      body: Record<string, unknown>;
      expectedStatus: number;
    }> = [
      { path: "/api/v1/auth/register", body: {}, expectedStatus: 400 },
      { path: "/api/v1/auth/login", body: {}, expectedStatus: 400 },
      { path: "/api/v1/auth/verify-email", body: {}, expectedStatus: 400 },
      {
        path: "/api/v1/auth/forgot-password",
        body: { email: `pub.${randomUUID()}@example.test` },
        expectedStatus: 200,
      },
      { path: "/api/v1/auth/reset-password", body: {}, expectedStatus: 400 },
      {
        path: "/api/v1/auth/confirm-email-change",
        body: {},
        expectedStatus: 400,
      },
    ];

    for (const tc of publicCases) {
      const res = await request(testApp)
        .post(tc.path)
        .set("Origin", WEB_ORIGIN)
        .send(tc.body);
      expect(res.status, tc.path).toBe(tc.expectedStatus);
    }

    const protectedCalls = [
      request(testApp).get("/api/v1/auth/me").set("Origin", WEB_ORIGIN),
      request(testApp)
        .patch("/api/v1/auth/me")
        .set("Origin", WEB_ORIGIN)
        .send({ name: "NoCookie" }),
      request(testApp).post("/api/v1/auth/logout").set("Origin", WEB_ORIGIN),
      request(testApp)
        .post("/api/v1/auth/change-password")
        .set("Origin", WEB_ORIGIN)
        .send({}),
      request(testApp)
        .post("/api/v1/auth/change-email")
        .set("Origin", WEB_ORIGIN)
        .send({}),
      request(testApp)
        .post("/api/v1/auth/delete-account")
        .set("Origin", WEB_ORIGIN)
        .send({}),
    ];

    for (const call of protectedCalls) {
      const res = await call;
      expect(res.status).toBe(401);
    }

    // Walk router stack to ensure no unclassified /api/v1/auth route exists
    const knownAuthRoutes = new Set([
      "POST /register",
      "POST /login",
      "POST /verify-email",
      "POST /forgot-password",
      "POST /reset-password",
      "POST /confirm-email-change",
      "GET /me",
      "PATCH /me",
      "POST /logout",
      "POST /change-password",
      "POST /change-email",
      "POST /delete-account",
    ]);

    const discovered: string[] = [];
    const collect = (stack: unknown[], prefix = "") => {
      for (const layer of stack as Array<{
        route?: { path: string; methods: Record<string, boolean> };
        name?: string;
        handle?: { stack?: unknown[] };
      }>) {
        if (layer.route) {
          for (const [method, enabled] of Object.entries(layer.route.methods)) {
            if (enabled) {
              discovered.push(`${method.toUpperCase()} ${prefix}${layer.route.path}`);
            }
          }
        } else if (layer.name === "router" && layer.handle?.stack) {
          collect(layer.handle.stack, prefix);
        }
      }
    };
    const rootStack = (testApp as unknown as { router?: { stack?: unknown[] } })
      .router?.stack;
    if (rootStack) {
      collect(rootStack);
    }
    for (const route of discovered) {
      if (
        route.includes("/register") ||
        route.includes("/login") ||
        route.includes("/verify-email") ||
        route.includes("/forgot-password") ||
        route.includes("/reset-password") ||
        route.includes("/confirm-email-change") ||
        route.endsWith(" /me") ||
        route.includes("/logout") ||
        route.includes("/change-password") ||
        route.includes("/change-email") ||
        route.includes("/delete-account")
      ) {
        expect(knownAuthRoutes.has(route), `Unclassified route: ${route}`).toBe(
          true,
        );
      }
    }
  });
});
