import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { buildApp } from "../src/build-app.js";
import {
  ensureAuthIndexes,
  ensureInvitationIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type ProjectDocument,
  type SessionDocument,
  type UserDocument,
  type WorkspaceDocument,
} from "../src/auth/collections.js";
import { createOpaqueToken, hashToken } from "../src/auth/crypto.js";
import { SESSION_COOKIE } from "../src/auth/middleware.js";
import { createInvitationRouter } from "../src/invitations/router.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_invites_test_${randomUUID().replace(/-/g, "")}`;

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
}

describe("Phase 3b invitations and member management", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    await ensureWorkspaceProjectIndexes(db);
    await ensureIssueIndexes(db);
    await ensureInvitationIndexes(db);
    app = buildApp(db, {
      encryptionKey: Buffer.alloc(32, 7),
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
    });
  });

  afterAll(async () => {
    if (client) {
      await client.db(TEST_DATABASE).dropDatabase();
      await client.close();
    }
  });

  async function createActor(
    label: string,
    isEmailVerified = true,
  ): Promise<Actor> {
    const now = new Date();
    const user: UserDocument = {
      _id: new ObjectId(),
      name: label,
      email: `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}.${randomUUID()}@example.test`,
      passwordHash: "unused",
      isEmailVerified,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const token = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const session: SessionDocument = {
      _id: new ObjectId(),
      userId: user._id,
      tokenHash: hashToken(token),
      csrfToken,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    };
    await db!.collection<UserDocument>("users").insertOne(user);
    await db!.collection<SessionDocument>("sessions").insertOne(session);
    return {
      user,
      cookie: `${SESSION_COOKIE}=${token}`,
      csrfToken,
    };
  }

  async function seedWorkspace(creator: Actor) {
    const now = new Date();
    const workspaceId = new ObjectId();
    const membershipId = new ObjectId();
    await db!.collection<WorkspaceDocument>("workspaces").insertOne({
      _id: workspaceId,
      name: "Invite Test Workspace",
      slug: `ws-${randomUUID().slice(0, 8)}`,
      ownerId: creator.user._id,
      createdAt: now,
      updatedAt: now,
    });
    await db!.collection<MembershipDocument>("memberships").insertOne({
      _id: membershipId,
      workspaceId,
      userId: creator.user._id,
      role: "ADMIN",
      joinedAt: now,
    });
    return {
      workspaceId: workspaceId.toHexString(),
      adminMembershipId: membershipId.toHexString(),
    };
  }

  it("handles invite lifecycle, verified-email checks, and cross-workspace 404", async () => {
    const admin = await createActor("InvAdmin");
    const invitee = await createActor("Invitee", true);
    const unverified = await createActor("Unverified", false);
    const outsider = await createActor("Outsider", true);

    const { workspaceId } = await seedWorkspace(admin);

    // Outsider gets 404
    const outsiderMembers = await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/members`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderMembers.status).toBe(404);

    // ADMIN invites invitee as DEVELOPER
    const inviteRes = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ email: invitee.user.email, role: "DEVELOPER" });
    expect(inviteRes.status).toBe(201);
    const invitationId = inviteRes.body.data.invitation.id as string;

    // Wrong account gets 404 on accept
    const wrongAccept = await request(app)
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken);
    expect(wrongAccept.status).toBe(404);

    // Unverified account gets 403
    const unverifiedAccept = await request(app)
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", unverified.cookie)
      .set("X-CSRF-Token", unverified.csrfToken);
    expect(unverifiedAccept.status).toBe(403);

    // Invitee sees it in Inbox and accepts
    const inboxRes = await request(app)
      .get("/api/v1/invitations/inbox")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", invitee.cookie);
    expect(inboxRes.status).toBe(200);
    expect(inboxRes.body.data.items).toHaveLength(1);

    const acceptRes = await request(app)
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", invitee.cookie)
      .set("X-CSRF-Token", invitee.csrfToken);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.membership.role).toBe("DEVELOPER");

    // Second accept returns 409
    const doubleAccept = await request(app)
      .post(`/api/v1/invitations/${invitationId}/accept`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", invitee.cookie)
      .set("X-CSRF-Token", invitee.csrfToken);
    expect(doubleAccept.status).toBe(409);

    // Inviting an existing member returns 409
    const dupInvite = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ email: invitee.user.email, role: "VIEWER" });
    expect(dupInvite.status).toBe(409);
  });

  it("enforces atomic last-ADMIN protection and unassigns issues on removal", async () => {
    const admin1 = await createActor("AdminOne");
    const admin2 = await createActor("AdminTwo");
    const { workspaceId, adminMembershipId } = await seedWorkspace(admin1);

    const admin2MembershipId = new ObjectId();
    await db!.collection<MembershipDocument>("memberships").insertOne({
      _id: admin2MembershipId,
      workspaceId: new ObjectId(workspaceId),
      userId: admin2.user._id,
      role: "ADMIN",
      joinedAt: new Date(),
    });

    // Seed a project and an issue assigned to admin2
    const now = new Date();
    const projectId = new ObjectId();
    await db!.collection<ProjectDocument>("projects").insertOne({
      _id: projectId,
      workspaceId: new ObjectId(workspaceId),
      name: "Core",
      key: "CORE",
      normalizedKey: "core",
      createdBy: admin1.user._id,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });
    const issueId = new ObjectId();
    await db!.collection<IssueDocument>("issues").insertOne({
      _id: issueId,
      workspaceId: new ObjectId(workspaceId),
      projectId,
      issueKey: "CORE-1",
      title: "Assigned to AdminTwo",
      description: "",
      type: "BUG",
      category: "OTHER",
      categoryRevision: 0,
      status: "OPEN",
      priority: "MEDIUM",
      severity: "MINOR",
      labels: [],
      reporterId: admin1.user._id,
      assigneeId: admin2.user._id,
      version: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    // Concurrent last-ADMIN demote: repeat 20 times to prove invariant never breaks
    for (let i = 0; i < 20; i += 1) {
      await db!
        .collection<MembershipDocument>("memberships")
        .updateMany(
          { workspaceId: new ObjectId(workspaceId) },
          { $set: { role: "ADMIN" } },
        );

      const [r1, r2] = await Promise.all([
        request(app)
          .patch(
            `/api/v1/workspaces/${workspaceId}/members/${admin2MembershipId.toHexString()}`,
          )
          .set("Origin", WEB_ORIGIN)
          .set("Cookie", admin1.cookie)
          .set("X-CSRF-Token", admin1.csrfToken)
          .send({ role: "DEVELOPER" }),
        request(app)
          .patch(`/api/v1/workspaces/${workspaceId}/members/${adminMembershipId}`)
          .set("Origin", WEB_ORIGIN)
          .set("Cookie", admin2.cookie)
          .set("X-CSRF-Token", admin2.csrfToken)
          .send({ role: "DEVELOPER" }),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses[0]).toBe(200);
      expect([403, 409]).toContain(statuses[1]);

      const remainingAdmins = await db!
        .collection<MembershipDocument>("memberships")
        .countDocuments({
          workspaceId: new ObjectId(workspaceId),
          role: "ADMIN",
        });
      expect(remainingAdmins).toBe(1);
    }

    // Deterministic 409 test: single remaining ADMIN tries to demote or remove themselves
    const onlyAdmin =
      (await db!
        .collection<MembershipDocument>("memberships")
        .findOne({ _id: new ObjectId(adminMembershipId) }))?.role === "ADMIN"
        ? { actor: admin1, membershipId: adminMembershipId }
        : { actor: admin2, membershipId: admin2MembershipId.toHexString() };

    const selfDemote = await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/members/${onlyAdmin.membershipId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", onlyAdmin.actor.cookie)
      .set("X-CSRF-Token", onlyAdmin.actor.csrfToken)
      .send({ role: "DEVELOPER" });
    expect(selfDemote.status).toBe(409);

    const selfRemove = await request(app)
      .delete(`/api/v1/workspaces/${workspaceId}/members/${onlyAdmin.membershipId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", onlyAdmin.actor.cookie)
      .set("X-CSRF-Token", onlyAdmin.actor.csrfToken);
    expect(selfRemove.status).toBe(409);

    // If admin1 is still ADMIN, remove admin2 and verify issue unassignment
    const admin1Member = await db!
      .collection<MembershipDocument>("memberships")
      .findOne({ _id: new ObjectId(adminMembershipId) });
    if (admin1Member?.role === "ADMIN") {
      const delRes = await request(app)
        .delete(
          `/api/v1/workspaces/${workspaceId}/members/${admin2MembershipId.toHexString()}`,
        )
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin1.cookie)
        .set("X-CSRF-Token", admin1.csrfToken);
      expect(delRes.status).toBe(200);

      const updatedIssue = await db!
        .collection<IssueDocument>("issues")
        .findOne({ _id: issueId });
      expect(updatedIssue?.assigneeId).toBeNull();

      const activity = await db!
        .collection<IssueActivityDocument>("issue_activities")
        .findOne({ issueId });
      expect(activity?.action).toBe("UPDATED");
    }
  });

  it("saves invitation and returns emailSent: false when SMTP transport fails", async () => {
    const failingApp = buildApp(db!, {
      encryptionKey: Buffer.alloc(32, 7),
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: true,
      smtp: {
        host: "127.0.0.1",
        port: 1,
        secure: false,
        from: "BugTrack <no-reply@localhost>",
      },
    });

    const admin = await createActor("FailMailAdmin");
    const { workspaceId } = await seedWorkspace(admin);

    const inviteRes = await request(failingApp)
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ email: "failmail@example.test", role: "VIEWER" });

    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.data.emailSent).toBe(false);

    const invitationId = inviteRes.body.data.invitation.id as string;
    const resendRes = await request(failingApp)
      .post(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/resend`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);

    expect(resendRes.status).toBe(200);
    expect(resendRes.body.data.emailSent).toBe(false);

    // Non-ADMIN roles get 403 on resend
    for (const role of ["PROJECT_MANAGER", "DEVELOPER", "VIEWER"] as const) {
      const member = await createActor(`Resend${role}`);
      await db!.collection<MembershipDocument>("memberships").insertOne({
        _id: new ObjectId(),
        workspaceId: new ObjectId(workspaceId),
        userId: member.user._id,
        role,
        joinedAt: new Date(),
      });
      const forbiddenRes = await request(failingApp)
        .post(
          `/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/resend`,
        )
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", member.cookie)
        .set("X-CSRF-Token", member.csrfToken);
      expect(forbiddenRes.status).toBe(403);
    }

    // Expired invitation cannot be resent (404)
    await db!
      .collection("invitations")
      .updateOne(
        { _id: new ObjectId(invitationId) },
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
    const expiredResend = await request(failingApp)
      .post(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/resend`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(expiredResend.status).toBe(404);
  });
});
