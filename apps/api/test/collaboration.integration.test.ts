import { randomUUID } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { io as ioClient } from "socket.io-client";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  ensureAuthIndexes,
  ensureCollaborationIndexes,
  ensureInvitationIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
  type IssueDocument,
  type MembershipDocument,
  type ProjectDocument,
  type SessionDocument,
  type UserDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../src/auth/collections.js";
import { createOpaqueToken, hashToken } from "../src/auth/crypto.js";
import { SESSION_COOKIE } from "../src/auth/middleware.js";
import { createAuthRouter } from "../src/auth/router.js";
import { createCollaborationRouter } from "../src/collaboration/router.js";
import { createInvitationRouter } from "../src/invitations/router.js";
import { createIssueRouter } from "../src/issues/router.js";
import { createRealtimeHub, type RealtimeHub } from "../src/realtime/socket.js";
import { createWorkspaceProjectRouter } from "../src/workspaces/router.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_collab_test_${randomUUID().replace(/-/g, "")}`;

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
  sessionId: ObjectId;
  expiresAt: Date;
}

describe("Phase 6 collaboration and Socket.IO", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let httpServer: HttpServer | undefined;
  let realtime: RealtimeHub | undefined;
  let baseUrl = "";

  function waitForEvent<T>(
    socket: ReturnType<typeof ioClient>,
    event: string,
    timeoutMs = 3000,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for socket event "${event}"`));
      }, timeoutMs);
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  }

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    await ensureWorkspaceProjectIndexes(db);
    await ensureIssueIndexes(db);
    await ensureInvitationIndexes(db);
    await ensureCollaborationIndexes(db);

    const appHolder: { app?: ReturnType<typeof createApp> } = {};
    httpServer = createServer((req, res) => {
      if (appHolder.app) appHolder.app(req, res);
    });
    realtime = createRealtimeHub(httpServer, db, WEB_ORIGIN);
    appHolder.app = createApp(
      createAuthRouter(db, {
        encryptionKey: Buffer.alloc(32, 7),
        webOrigin: WEB_ORIGIN,
        emailDeliveryConfigured: false,
        realtime,
      }),
      WEB_ORIGIN,
      createWorkspaceProjectRouter(db, WEB_ORIGIN),
      createIssueRouter(db, WEB_ORIGIN),
      createInvitationRouter(db, { webOrigin: WEB_ORIGIN, realtime }),
      createCollaborationRouter(db, realtime),
    );

    await new Promise<void>((resolve) => {
      httpServer!.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address();
    if (addr && typeof addr === "object") {
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
  });

  afterAll(async () => {
    if (realtime) await realtime.close();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    if (client) {
      await client.db(TEST_DATABASE).dropDatabase();
      await client.close();
    }
  });

  async function createActor(label: string): Promise<Actor> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const user: UserDocument = {
      _id: new ObjectId(),
      name: label,
      email: `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}.${randomUUID()}@example.test`,
      passwordHash: "unused",
      isEmailVerified: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const token = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const sessionId = new ObjectId();
    const session: SessionDocument = {
      _id: sessionId,
      userId: user._id,
      tokenHash: hashToken(token),
      csrfToken,
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    };
    await db!.collection<UserDocument>("users").insertOne(user);
    await db!.collection<SessionDocument>("sessions").insertOne(session);
    return {
      user,
      cookie: `${SESSION_COOKIE}=${token}`,
      csrfToken,
      sessionId,
      expiresAt,
    };
  }

  async function seedWorkspaceIssue(
    admin: Actor,
    members: Array<{ actor: Actor; role: WorkspaceRole }>,
    options?: { projectStatus?: "ACTIVE" | "ARCHIVED"; issueArchived?: boolean },
  ) {
    const now = new Date();
    const workspaceId = new ObjectId();
    const projectId = new ObjectId();
    const issueId = new ObjectId();

    await db!.collection<WorkspaceDocument>("workspaces").insertOne({
      _id: workspaceId,
      name: "Collab Workspace",
      slug: `ws-${randomUUID().slice(0, 8)}`,
      ownerId: admin.user._id,
      createdAt: now,
      updatedAt: now,
    });

    const membershipDocs: MembershipDocument[] = [
      {
        _id: new ObjectId(),
        workspaceId,
        userId: admin.user._id,
        role: "ADMIN",
        joinedAt: now,
      },
      ...members.map((m) => ({
        _id: new ObjectId(),
        workspaceId,
        userId: m.actor.user._id,
        role: m.role,
        joinedAt: now,
      })),
    ];
    await db!.collection<MembershipDocument>("memberships").insertMany(membershipDocs);

    await db!.collection<ProjectDocument>("projects").insertOne({
      _id: projectId,
      workspaceId,
      name: "Collab Project",
      key: "COL",
      normalizedKey: "col",
      createdBy: admin.user._id,
      status: options?.projectStatus ?? "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });

    await db!.collection<IssueDocument>("issues").insertOne({
      _id: issueId,
      workspaceId,
      projectId,
      issueKey: "COL-1",
      title: "Test Issue",
      description: "",
      type: "BUG",
      category: "COLLABORATION",
      categoryRevision: 0,
      status: "OPEN",
      priority: "MEDIUM",
      severity: "MINOR",
      labels: [],
      reporterId: admin.user._id,
      assigneeId: members[0]?.actor.user._id ?? null,
      version: 1,
      archivedAt: options?.issueArchived ? now : null,
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceId: workspaceId.toHexString(),
      projectId: projectId.toHexString(),
      issueId: issueId.toHexString(),
      membershipDocs,
    };
  }

  it("enforces comment permissions, mentions, notifications, and soft delete", async () => {
    const admin = await createActor("ColAdmin");
    const dev = await createActor("ColDev");
    const viewer = await createActor("ColViewer");
    const outsider = await createActor("ColOutsider");

    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(admin, [
      { actor: dev, role: "DEVELOPER" },
      { actor: viewer, role: "VIEWER" },
    ]);

    const commentsUrl = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments`;

    // VIEWER cannot post (403)
    const viewerPost = await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie)
      .set("X-CSRF-Token", viewer.csrfToken)
      .send({ content: "Viewer comment" });
    expect(viewerPost.status).toBe(403);

    // Outsider gets 404 on EVERY comment and notification route
    const outsiderGet = await request(baseUrl)
      .get(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderGet.status).toBe(404);

    const outsiderPost = await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken)
      .send({ content: "Outsider comment" });
    expect(outsiderPost.status).toBe(404);

    const fakeCommentId = new ObjectId().toHexString();
    const outsiderPatch = await request(baseUrl)
      .patch(`${commentsUrl}/${fakeCommentId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken)
      .send({ content: "Outsider edit" });
    expect(outsiderPatch.status).toBe(404);

    const outsiderDelete = await request(baseUrl)
      .delete(`${commentsUrl}/${fakeCommentId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken);
    expect(outsiderDelete.status).toBe(404);

    const outsiderNotifs = await request(baseUrl)
      .get(`/api/v1/workspaces/${workspaceId}/notifications`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderNotifs.status).toBe(404);

    const fakeNotifId = new ObjectId().toHexString();
    const outsiderRead = await request(baseUrl)
      .post(`/api/v1/workspaces/${workspaceId}/notifications/${fakeNotifId}/read`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken);
    expect(outsiderRead.status).toBe(404);

    const outsiderReadAll = await request(baseUrl)
      .post(`/api/v1/workspaces/${workspaceId}/notifications/read-all`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie)
      .set("X-CSRF-Token", outsider.csrfToken);
    expect(outsiderReadAll.status).toBe(404);

    // Control: the same outsider gets 200 on a workspace where they ARE a member
    const outsiderOwn = await seedWorkspaceIssue(outsider, []);
    const outsiderOwnNotifs = await request(baseUrl)
      .get(`/api/v1/workspaces/${outsiderOwn.workspaceId}/notifications`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderOwnNotifs.status).toBe(200);

    // Non-member mention rejected (400)
    const badMention = await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .send({
        content: "Mentioning outsider",
        mentionedUserIds: [outsider.user._id.toHexString()],
      });
    expect(badMention.status).toBe(400);

    // DEV posts comment mentioning admin (reporter) -> 1 MENTION notification for admin, 0 for dev
    const secretText = "Secret comment body";
    const postRes = await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .send({
        content: secretText,
        mentionedUserIds: [admin.user._id.toHexString()],
      });
    expect(postRes.status).toBe(201);
    const commentId = postRes.body.data.comment.id as string;

    // Admin has 1 MENTION notification without comment body
    const adminNotifs = await request(baseUrl)
      .get(`/api/v1/workspaces/${workspaceId}/notifications`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(adminNotifs.status).toBe(200);
    expect(adminNotifs.body.data.items).toHaveLength(1);
    expect(adminNotifs.body.data.items[0].type).toBe("MENTION");
    expect(adminNotifs.body.data.items[0].message).not.toContain(secretText);

    // Dev (commenter) has 0 notifications
    const devNotifs = await request(baseUrl)
      .get(`/api/v1/workspaces/${workspaceId}/notifications`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie);
    expect(devNotifs.status).toBe(200);
    expect(devNotifs.body.data.items).toHaveLength(0);

    // Soft delete hides content
    const delRes = await request(baseUrl)
      .delete(`${commentsUrl}/${commentId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken);
    expect(delRes.status).toBe(200);

    const listAfterDel = await request(baseUrl)
      .get(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie);
    expect(listAfterDel.status).toBe(200);
    expect(listAfterDel.body.data.items[0].deleted).toBe(true);
    expect(listAfterDel.body.data.items[0].content).toBeNull();
  });

  it("authenticates Socket.IO, emits ID-only events, and disconnects removed members", async () => {
    const admin = await createActor("SockAdmin");
    const dev = await createActor("SockDev");
    const { workspaceId, projectId, issueId, membershipDocs } =
      await seedWorkspaceIssue(admin, [{ actor: dev, role: "DEVELOPER" }]);

    // Foreign origin rejected
    await expect(
      new Promise<void>((resolve, reject) => {
        const sock = ioClient(baseUrl, {
          extraHeaders: {
            Origin: "https://evil.example",
            Cookie: dev.cookie,
          },
        });
        sock.on("connect", () => {
          sock.disconnect();
          reject(new Error("Should not connect with foreign origin"));
        });
        sock.on("connect_error", () => {
          sock.disconnect();
          resolve();
        });
      }),
    ).resolves.toBeUndefined();

    // Valid connection
    const devSocket = ioClient(baseUrl, {
      extraHeaders: {
        Origin: WEB_ORIGIN,
        Cookie: dev.cookie,
      },
    });
    await new Promise<void>((resolve) => devSocket.on("connect", () => resolve()));

    // Session idle timer was NOT extended
    const sessionAfterConnect = await db!
      .collection<SessionDocument>("sessions")
      .findOne({ _id: dev.sessionId });
    expect(sessionAfterConnect?.expiresAt.getTime()).toBe(
      dev.expiresAt.getTime(),
    );

    const joinAck = await new Promise<{ ok: boolean }>((resolve) => {
      devSocket.emit("join", { type: "issue", id: issueId }, resolve);
    });
    expect(joinAck.ok).toBe(true);

    const eventPromise = waitForEvent<{
      workspaceId: string;
      projectId: string;
      issueId: string;
    }>(devSocket, "comment:created");

    const commentsUrl = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments`;
    const commentRes = await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ content: "Hello realtime" });
    expect(commentRes.status).toBe(201);

    const receivedEvent = await eventPromise;
    expect(receivedEvent).toMatchObject({
      workspaceId,
      projectId,
      issueId,
    });

    // Remove dev -> socket disconnects and receives no further events
    const devMembership = membershipDocs.find((m) =>
      m.userId.equals(dev.user._id),
    )!;
    const disconnectedPromise = waitForEvent<void>(devSocket, "disconnect");

    const removeRes = await request(baseUrl)
      .delete(
        `/api/v1/workspaces/${workspaceId}/members/${devMembership._id.toHexString()}`,
      )
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(removeRes.status).toBe(200);
    await disconnectedPromise;

    let receivedAfterRemoval = false;
    devSocket.on("comment:created", () => {
      receivedAfterRemoval = true;
    });
    await request(baseUrl)
      .post(commentsUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ content: "After removal" });
    expect(receivedAfterRemoval).toBe(false);

    devSocket.close();
  });

  it("disconnects sockets on logout and on session expiry", async () => {
    const admin = await createActor("ExpAdmin");
    const dev = await createActor("ExpDev");
    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(admin, [
      { actor: dev, role: "DEVELOPER" },
    ]);

    // 1. Logout disconnects socket
    const devSocket = ioClient(baseUrl, {
      extraHeaders: { Origin: WEB_ORIGIN, Cookie: dev.cookie },
    });
    await waitForEvent<void>(devSocket, "connect");
    const logoutDisconnect = waitForEvent<void>(devSocket, "disconnect");

    const logoutRes = await request(baseUrl)
      .post("/api/v1/auth/logout")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken);
    expect(logoutRes.status).toBe(204);
    await logoutDisconnect;
    devSocket.close();

    // 2. Short-lived session expires and disconnects socket
    const shortUser = await createActor("ShortUser");
    await db!.collection<SessionDocument>("sessions").updateOne(
      { _id: shortUser.sessionId },
      { $set: { expiresAt: new Date(Date.now() + 150) } },
    );

    const shortSocket = ioClient(baseUrl, {
      extraHeaders: { Origin: WEB_ORIGIN, Cookie: shortUser.cookie },
    });
    await waitForEvent<void>(shortSocket, "connect");
    await waitForEvent<void>(shortSocket, "disconnect", 3000);

    let receivedAfterExpiry = false;
    shortSocket.on("comment:created", () => {
      receivedAfterExpiry = true;
    });
    await request(baseUrl)
      .post(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments`,
      )
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ content: "After expiry" });
    expect(receivedAfterExpiry).toBe(false);
    shortSocket.close();
  });
});
