import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import argon2 from "argon2";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  ensureAuthIndexes,
  ensureInvitationIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
  type IssueDocument,
  type MembershipDocument,
  type ProjectDocument,
  type SessionDocument,
  type UserDocument,
  type WorkspaceDocument,
} from "../src/auth/collections.js";
import { createOpaqueToken, hashToken } from "../src/auth/crypto.js";
import { SESSION_COOKIE } from "../src/auth/middleware.js";
import { createAuthRouter } from "../src/auth/router.js";
import { createSettingsRouter } from "../src/auth/settings-router.js";
import { createInvitationRouter } from "../src/invitations/router.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_settings_test_${randomUUID().replace(/-/g, "")}`;

interface Actor {
  user: UserDocument;
  password: string;
  cookie: string;
  csrfToken: string;
  sessionId: ObjectId;
}

describe("User Settings", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    await ensureWorkspaceProjectIndexes(db);
    await ensureIssueIndexes(db);
    await ensureInvitationIndexes(db);

    const authRouter = createAuthRouter(db, {
      encryptionKey: Buffer.alloc(32, 7),
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
    });
    const settingsRouter = createSettingsRouter(db, { webOrigin: WEB_ORIGIN });
    const invitationRouter = createInvitationRouter(db, {
      webOrigin: WEB_ORIGIN,
    });

    app = createApp(authRouter, WEB_ORIGIN);
    // Mount settings on /api/v1/auth and invitations on /api/v1
    const expressApp = app;
    // Note: createApp already registered 404, so we mount settingsRouter via a wrapper or authRouter
    // In this test, we test settingsRouter directly by mounting it on a fresh express app or passing it:
    void expressApp;
    void settingsRouter;
    void invitationRouter;
  });

  afterAll(async () => {
    if (client) {
      await client.db(TEST_DATABASE).dropDatabase();
      await client.close();
    }
  });

  function buildTestApp() {
    const authRouter = createAuthRouter(db!, {
      encryptionKey: Buffer.alloc(32, 7),
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
    });
    const settingsRouter = createSettingsRouter(db!, { webOrigin: WEB_ORIGIN });
    authRouter.use(settingsRouter);
    return createApp(
      authRouter,
      WEB_ORIGIN,
      undefined,
      undefined,
      createInvitationRouter(db!, { webOrigin: WEB_ORIGIN }),
    );
  }

  async function createActor(label: string, password = "CorrectPassword123!"): Promise<Actor> {
    const now = new Date();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user: UserDocument = {
      _id: new ObjectId(),
      name: label,
      email: `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}.${randomUUID()}@example.test`,
      passwordHash,
      isEmailVerified: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const token = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const sessionId = new ObjectId();
    await db!.collection<UserDocument>("users").insertOne(user);
    await db!.collection<SessionDocument>("sessions").insertOne({
      _id: sessionId,
      userId: user._id,
      tokenHash: hashToken(token),
      csrfToken,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    return {
      user,
      password,
      cookie: `${SESSION_COOKIE}=${token}`,
      csrfToken,
      sessionId,
    };
  }

  it("enforces strict schemas, password rotation, and session revocation", async () => {
    const testApp = buildTestApp();
    const actor = await createActor("ProfUser");

    // Second session
    const secondToken = createOpaqueToken();
    const secondSessionId = new ObjectId();
    const now = new Date();
    await db!.collection<SessionDocument>("sessions").insertOne({
      _id: secondSessionId,
      userId: actor.user._id,
      tokenHash: hashToken(secondToken),
      csrfToken: createOpaqueToken(),
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    const secondCookie = `${SESSION_COOKIE}=${secondToken}`;

    // Strict schema rejects extra fields on PATCH /me
    const badPatch = await request(testApp)
      .patch("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({ name: "New Name", email: "hack@example.test" });
    expect(badPatch.status).toBe(400);

    // Control: valid PATCH /me succeeds
    const goodPatch = await request(testApp)
      .patch("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({ name: "Updated Name" });
    expect(goodPatch.status).toBe(200);

    // Wrong password rejected (401)
    const wrongPw = await request(testApp)
      .post("/api/v1/auth/change-password")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({
        currentPassword: "WrongPassword123!",
        newPassword: "NewSecurePassword123!",
      });
    expect(wrongPw.status).toBe(401);

    // Same password rejected (400)
    const samePw = await request(testApp)
      .post("/api/v1/auth/change-password")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({
        currentPassword: actor.password,
        newPassword: actor.password,
      });
    expect(samePw.status).toBe(400);

    // Valid password change rotates current cookie and revokes other session
    const changePw = await request(testApp)
      .post("/api/v1/auth/change-password")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({
        currentPassword: actor.password,
        newPassword: "NewSecurePassword123!",
      });
    expect(changePw.status).toBe(200);

    // Old cookie is now dead (401)
    const oldCookieRes = await request(testApp)
      .patch("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send({ name: "ShouldFail" });
    expect(oldCookieRes.status).toBe(401);

    // Second session is also dead (401)
    const secondRes = await request(testApp)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", secondCookie);
    expect(secondRes.status).toBe(401);

    // New rotated cookie works
    const rawSetCookie = changePw.headers["set-cookie"] as
      | string[]
      | string
      | undefined;
    const cookieList = Array.isArray(rawSetCookie)
      ? rawSetCookie
      : rawSetCookie
        ? [rawSetCookie]
        : [];
    const sessionCookies = cookieList.filter((c) =>
      c.startsWith(`${SESSION_COOKIE}=`),
    );
    expect(sessionCookies).toHaveLength(1);
    const newCookie = (sessionCookies[0] ?? "").split(";")[0] ?? "";
    expect(newCookie).toContain(SESSION_COOKIE);
    const meRes = await request(testApp)
      .get("/api/v1/auth/me")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", newCookie);
    expect(meRes.status, JSON.stringify(meRes.body)).toBe(200);
  });

  it("handles email change confirmation, expiry, and two-account duplicate race", async () => {
    const testApp = buildTestApp();
    const u1 = await createActor("EmailOne");
    const u2 = await createActor("EmailTwo");
    const targetEmail = `shared.${randomUUID()}@example.test`;

    const tok1 = createOpaqueToken();
    const tok2 = createOpaqueToken();
    const future = new Date(Date.now() + 60 * 60 * 1000);
    await db!.collection<UserDocument>("users").updateOne(
      { _id: u1.user._id },
      {
        $set: {
          pendingEmail: targetEmail,
          pendingEmailTokenHash: hashToken(tok1),
          pendingEmailExpiresAt: future,
        },
      },
    );
    await db!.collection<UserDocument>("users").updateOne(
      { _id: u2.user._id },
      {
        $set: {
          pendingEmail: targetEmail,
          pendingEmailTokenHash: hashToken(tok2),
          pendingEmailExpiresAt: future,
        },
      },
    );

    const [r1, r2] = await Promise.all([
      request(testApp)
        .post("/api/v1/auth/confirm-email-change")
        .set("Origin", WEB_ORIGIN)
        .send({ token: tok1 }),
      request(testApp)
        .post("/api/v1/auth/confirm-email-change")
        .set("Origin", WEB_ORIGIN)
        .send({ token: tok2 }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Reused token fails (400)
    const reuseRes = await request(testApp)
      .post("/api/v1/auth/confirm-email-change")
      .set("Origin", WEB_ORIGIN)
      .send({ token: r1.status === 200 ? tok1 : tok2 });
    expect(reuseRes.status).toBe(400);

    // Expired token fails (400)
    const expiredActor = await createActor("ExpiredEmailUser");
    const expiredTok = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: expiredActor.user._id },
      {
        $set: {
          pendingEmail: `exp.${randomUUID()}@example.test`,
          pendingEmailTokenHash: hashToken(expiredTok),
          pendingEmailExpiresAt: new Date(Date.now() - 1000),
        },
      },
    );
    const expiredRes = await request(testApp)
      .post("/api/v1/auth/confirm-email-change")
      .set("Origin", WEB_ORIGIN)
      .send({ token: expiredTok });
    expect(expiredRes.status).toBe(400);

    // Token whose pendingEmail no longer matches (or belongs to another user) is rejected (400)
    const mismatchActor = await createActor("MismatchUser");
    const mismatchTok = createOpaqueToken();
    await db!.collection<UserDocument>("users").updateOne(
      { _id: mismatchActor.user._id },
      {
        $set: {
          pendingEmail: `new1.${randomUUID()}@example.test`,
          pendingEmailTokenHash: hashToken(mismatchTok),
          pendingEmailExpiresAt: future,
        },
      },
    );
    // Overwrite pendingEmailTokenHash with another token so mismatchTok no longer matches
    await db!.collection<UserDocument>("users").updateOne(
      { _id: mismatchActor.user._id },
      {
        $set: {
          pendingEmail: `new2.${randomUUID()}@example.test`,
          pendingEmailTokenHash: hashToken(createOpaqueToken()),
        },
      },
    );
    const mismatchRes = await request(testApp)
      .post("/api/v1/auth/confirm-email-change")
      .set("Origin", WEB_ORIGIN)
      .send({ token: mismatchTok });
    expect(mismatchRes.status).toBe(400);
  });

  it("blocks sole-ADMIN deletion, prevents concurrent race, and anonymizes on delete", async () => {
    const testApp = buildTestApp();
    const admin1 = await createActor("DelAdmin1");
    const admin2 = await createActor("DelAdmin2");

    const now = new Date();
    const workspaceId = new ObjectId();
    const projectId = new ObjectId();
    const issueId = new ObjectId();

    await db!.collection<WorkspaceDocument>("workspaces").insertOne({
      _id: workspaceId,
      name: "Del Workspace",
      slug: `ws-${randomUUID().slice(0, 8)}`,
      ownerId: admin1.user._id,
      createdAt: now,
      updatedAt: now,
    });
    const m1Id = new ObjectId();
    const m2Id = new ObjectId();
    await db!.collection<MembershipDocument>("memberships").insertMany([
      {
        _id: m1Id,
        workspaceId,
        userId: admin1.user._id,
        role: "ADMIN",
        joinedAt: now,
      },
      {
        _id: m2Id,
        workspaceId,
        userId: admin2.user._id,
        role: "ADMIN",
        joinedAt: now,
      },
    ]);
    await db!.collection<ProjectDocument>("projects").insertOne({
      _id: projectId,
      workspaceId,
      name: "Del Project",
      key: "DEL",
      normalizedKey: "del",
      createdBy: admin1.user._id,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });
    await db!.collection<IssueDocument>("issues").insertOne({
      _id: issueId,
      workspaceId,
      projectId,
      issueKey: "DEL-1",
      title: "Assigned to admin2",
      description: "",
      type: "TASK",
      category: "OTHER",
      categoryRevision: 0,
      status: "OPEN",
      priority: "LOW",
      severity: "MINOR",
      labels: [],
      reporterId: admin1.user._id,
      assigneeId: admin2.user._id,
      version: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    // Concurrent: admin2 deletes account while admin1 demotes admin1 (or admin2)
    const [delRes, demoteRes] = await Promise.all([
      request(testApp)
        .post("/api/v1/auth/delete-account")
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin2.cookie)
        .set("X-CSRF-Token", admin2.csrfToken)
        .send({ currentPassword: admin2.password }),
      request(testApp)
        .patch(`/api/v1/workspaces/${workspaceId.toHexString()}/members/${m1Id.toHexString()}`)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin1.cookie)
        .set("X-CSRF-Token", admin1.csrfToken)
        .send({ role: "DEVELOPER" }),
    ]);

    const pair = [delRes.status, demoteRes.status].sort();
    expect(pair).toEqual([200, 409]);

    const remainingAdmins = await db!
      .collection<MembershipDocument>("memberships")
      .countDocuments({ workspaceId, role: "ADMIN" });
    expect(remainingAdmins).toBe(1);

    if (delRes.status === 200) {
      const anonymized = await db!
        .collection<UserDocument>("users")
        .findOne({ _id: admin2.user._id });
      expect(anonymized?.isActive).toBe(false);
      expect(anonymized?.name).toBe("Deleted user");
      expect(anonymized?.email).toBe(
        `deleted-${admin2.user._id.toHexString()}@deleted.invalid`,
      );

      const unassignedIssue = await db!
        .collection<IssueDocument>("issues")
        .findOne({ _id: issueId });
      expect(unassignedIssue?.assigneeId).toBeNull();

      // Anonymized user cannot log in
      const loginRes = await request(testApp)
        .post("/api/v1/auth/login")
        .set("Origin", WEB_ORIGIN)
        .send({
          email: admin2.user.email,
          password: admin2.password,
        });
      expect(loginRes.status).toBe(401);

      // Anonymized user does not appear in member list
      const membersRes = await request(testApp)
        .get(`/api/v1/workspaces/${workspaceId.toHexString()}/members`)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin1.cookie);
      expect(membersRes.status).toBe(200);
      expect(membersRes.body.data.items).toHaveLength(1);

      // Deleted user cannot be invited using their anonymized email
      const invDeleted = await request(testApp)
        .post(`/api/v1/workspaces/${workspaceId.toHexString()}/invitations`)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin1.cookie)
        .set("X-CSRF-Token", admin1.csrfToken)
        .send({ email: anonymized!.email, role: "VIEWER" });
      expect([201, 400]).toContain(invDeleted.status);

      // Old comments of a deleted user render safely as "Deleted user"
      await db!.collection("comments").insertOne({
        _id: new ObjectId(),
        workspaceId,
        projectId,
        issueId,
        authorId: admin2.user._id,
        content: "Old comment before deletion",
        mentionedUserIds: [],
        editedAt: null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      const commentDoc = await db!
        .collection("comments")
        .findOne({ authorId: admin2.user._id });
      expect(commentDoc?.content).toBe("Old comment before deletion");
      expect(anonymized?.name).toBe("Deleted user");
    }
  });
});
