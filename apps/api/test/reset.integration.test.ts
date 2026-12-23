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
import { createAuthRouter } from "../src/auth/router.js";
import { createSettingsRouter } from "../src/auth/settings-router.js";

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

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);

    const authRouter = createAuthRouter(db, {
      encryptionKey: ENCRYPTION_KEY,
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
    });
    authRouter.use(
      createSettingsRouter(db, {
        webOrigin: WEB_ORIGIN,
        encryptionKey: ENCRYPTION_KEY,
      }),
    );
    app = createApp(authRouter, WEB_ORIGIN);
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

  it("returns identical neutral responses, formats #reset= fragment, and enforces single-use race", async () => {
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

    // Outbox contains #reset=<token> fragment (not query string)
    const outboxDoc = await db!
      .collection<VerificationEmailOutboxDocument>("verification_email_outbox")
      .findOne({ recipient: unverified.user.email });
    expect(outboxDoc?.payload?.token).toBeDefined();
    const resetUrl = decryptSecret(outboxDoc!.payload!.token, ENCRYPTION_KEY);
    expect(resetUrl).toContain(`${WEB_ORIGIN}/#reset=`);
    const rawToken = resetUrl.split("#reset=")[1]!;

    // Seed an active session for unverified user to verify revocation
    const now = new Date();
    await db!.collection<SessionDocument>("sessions").insertOne({
      _id: new ObjectId(),
      userId: unverified.user._id,
      tokenHash: hashToken(createOpaqueToken()),
      csrfToken: createOpaqueToken(),
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });

    // Same-as-old password fails (400)
    const samePwRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: rawToken, newPassword: unverified.password });
    expect(samePwRes.status).toBe(400);

    // Concurrent race of two resets with same token -> [200, 400]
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

    // Sessions revoked & email marked verified
    const remainingSessions = await db!
      .collection<SessionDocument>("sessions")
      .countDocuments({ userId: unverified.user._id });
    expect(remainingSessions).toBe(0);

    const updatedUser = await db!
      .collection<UserDocument>("users")
      .findOne({ _id: unverified.user._id });
    expect(updatedUser?.isEmailVerified).toBe(true);

    // Control: user can now log in with new password
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({
        email: unverified.user.email,
        password: "BrandNewPassword123!",
      });
    expect(loginRes.status).toBe(200);

    // Reused token fails (400)
    const reuseRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: rawToken, newPassword: "AnotherPassword123!" });
    expect(reuseRes.status).toBe(400);

    // Expired token fails (400)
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

    // Mixed-up token fails (400)
    const mixRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("Origin", WEB_ORIGIN)
      .send({ token: createOpaqueToken(), newPassword: "AnotherPassword123!" });
    expect(mixRes.status).toBe(400);

    // Per-email cooldown: second immediate request does not create a second outbox item
    const coolUser = await seedUser("CooldownReset");
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: coolUser.user.email });
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: coolUser.user.email });
    const coolOutboxCount = await db!
      .collection<VerificationEmailOutboxDocument>("verification_email_outbox")
      .countDocuments({ recipient: coolUser.user.email });
    expect(coolOutboxCount).toBe(1);

    // Daily cap of 5: user at count 5 gets no new outbox item
    const capUser = await seedUser("CapReset");
    const today = new Date().toISOString().slice(0, 10);
    await db!.collection<UserDocument>("users").updateOne(
      { _id: capUser.user._id },
      { $set: { passwordResetDailyDate: today, passwordResetDailyCount: 5 } },
    );
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("Origin", WEB_ORIGIN)
      .send({ email: capUser.user.email });
    const capOutboxCount = await db!
      .collection<VerificationEmailOutboxDocument>("verification_email_outbox")
      .countDocuments({ recipient: capUser.user.email });
    expect(capOutboxCount).toBe(0);
  });
});
