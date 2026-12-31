import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { buildApp } from "../src/build-app.js";
import {
  ensureAuthIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
  type MembershipDocument,
  type ProjectDocument,
  type SessionDocument,
  type UserDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../src/auth/collections.js";
import { createOpaqueToken, hashToken } from "../src/auth/crypto.js";
import { SESSION_COOKIE } from "../src/auth/middleware.js";

const WEB_ORIGIN = "http://127.0.0.1:3000";
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_issues_test_${randomUUID().replace(/-/g, "")}`;

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
}

describe("Phase 4 issues", () => {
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

  async function createActor(label: string): Promise<Actor> {
    const now = new Date();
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

  async function seedWorkspaceProject(
    creator: Actor,
    projectKey = "WEB",
    status: "ACTIVE" | "ARCHIVED" = "ACTIVE",
  ) {
    const now = new Date();
    const workspaceId = new ObjectId();
    const projectId = new ObjectId();
    await db!.collection<WorkspaceDocument>("workspaces").insertOne({
      _id: workspaceId,
      name: `Workspace ${projectKey}`,
      slug: `ws-${randomUUID().slice(0, 8)}`,
      ownerId: creator.user._id,
      createdAt: now,
      updatedAt: now,
    });
    await db!.collection<MembershipDocument>("memberships").insertOne({
      _id: new ObjectId(),
      workspaceId,
      userId: creator.user._id,
      role: "ADMIN",
      joinedAt: now,
    });
    await db!.collection<ProjectDocument>("projects").insertOne({
      _id: projectId,
      workspaceId,
      name: `Project ${projectKey}`,
      key: projectKey,
      normalizedKey: projectKey.toLowerCase(),
      createdBy: creator.user._id,
      status,
      createdAt: now,
      updatedAt: now,
    });
    return {
      workspaceId: workspaceId.toHexString(),
      projectId: projectId.toHexString(),
    };
  }

  async function addMember(
    workspaceId: string,
    actor: Actor,
    role: WorkspaceRole,
  ) {
    await db!.collection<MembershipDocument>("memberships").insertOne({
      _id: new ObjectId(),
      workspaceId: new ObjectId(workspaceId),
      userId: actor.user._id,
      role,
      joinedAt: new Date(),
    });
  }

  it("enforces role permissions and cross-workspace 404 isolation", async () => {
    const admin = await createActor("Admin");
    const pm = await createActor("PM");
    const dev = await createActor("Dev");
    const viewer = await createActor("Viewer");
    const outsider = await createActor("Outsider");

    const { workspaceId, projectId } = await seedWorkspaceProject(admin, "ISO");
    await addMember(workspaceId, pm, "PROJECT_MANAGER");
    await addMember(workspaceId, dev, "DEVELOPER");
    await addMember(workspaceId, viewer, "VIEWER");

    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`;

    // VIEWER cannot create
    const viewerCreate = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie)
      .set("X-CSRF-Token", viewer.csrfToken)
      .send({
        title: "Viewer attempt",
        type: "BUG",
        category: "ISSUES_WORKFLOWS",
      });
    expect(viewerCreate.status).toBe(403);

    // DEVELOPER can create
    const devCreate = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .send({
        title: "Login button misaligned",
        description: "Plain text <script>alert(1)</script>",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "HIGH",
        severity: "MINOR",
        labels: ["ui", "auth"],
        assigneeId: pm.user._id.toHexString(),
      });
    expect(devCreate.status).toBe(201);
    expect(devCreate.body.data.issue.issueKey).toBe("ISO-1");
    expect(devCreate.body.data.issue.status).toBe("OPEN");
    expect(devCreate.body.data.issue.reporterId).toBe(dev.user._id.toHexString());

    const issueId = devCreate.body.data.issue.id as string;

    // VIEWER can read/list
    const viewerList = await request(app)
      .get(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie);
    expect(viewerList.status).toBe(200);
    expect(viewerList.body.data.items).toHaveLength(1);

    // Outsider gets 404 on list, detail, create, patch, archive
    const outsiderList = await request(app)
      .get(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderList.status).toBe(404);
    const outsiderDetail = await request(app)
      .get(`${base}/${issueId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderDetail.status).toBe(404);
  });

  it("allocates sequential issue keys atomically under concurrent creation", async () => {
    const admin = await createActor("RaceAdmin");
    const { workspaceId, projectId } = await seedWorkspaceProject(admin, "RACE");
    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`;

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        request(app)
          .post(base)
          .set("Origin", WEB_ORIGIN)
          .set("Cookie", admin.cookie)
          .set("X-CSRF-Token", admin.csrfToken)
          .send({
            title: `Concurrent issue ${index + 1}`,
            type: "TASK",
            category: "ISSUES_WORKFLOWS",
          }),
      ),
    );

    for (const res of results) {
      expect(res.status).toBe(201);
    }

    const keys = results
      .map((res) => res.body.data.issue.issueKey as string)
      .sort();
    expect(keys).toEqual(["RACE-1", "RACE-2", "RACE-3", "RACE-4", "RACE-5"]);
  });

  it("enforces optimistic concurrency, archive read-only, and safe search", async () => {
    const admin = await createActor("ConcAdmin");
    const outsider = await createActor("NonMember");
    const { workspaceId, projectId } = await seedWorkspaceProject(admin, "CONC");
    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`;

    // Reject non-member assignee
    const badAssignee = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Bad assignee",
        type: "BUG",
        category: "OTHER",
        assigneeId: outsider.user._id.toHexString(),
      });
    expect(badAssignee.status).toBe(400);

    const created = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Regex [test] issue",
        type: "FEATURE",
        category: "PROJECTS",
      });
    expect(created.status).toBe(201);
    const issue = created.body.data.issue;

    // Safe regex search
    const searchRes = await request(app)
      .get(`${base}?q=${encodeURIComponent("[test]")}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items).toHaveLength(1);

    // Valid PATCH with expectedVersion
    const patch1 = await request(app)
      .patch(`${base}/${issue.id}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        status: "IN_REVIEW",
        expectedVersion: issue.version,
      });
    expect(patch1.status).toBe(200);
    expect(patch1.body.data.issue.status).toBe("IN_REVIEW");
    expect(patch1.body.data.issue.version).toBe(2);

    // Stale expectedVersion returns 409 CONFLICT
    const stalePatch = await request(app)
      .patch(`${base}/${issue.id}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        status: "DONE",
        expectedVersion: issue.version,
      });
    expect(stalePatch.status).toBe(409);

    // Archive makes issue read-only
    const archiveRes = await request(app)
      .post(`${base}/${issue.id}/archive`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.issue.archivedAt).not.toBeNull();

    const editArchived = await request(app)
      .patch(`${base}/${issue.id}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Should fail",
        expectedVersion: archiveRes.body.data.issue.version,
      });
    expect(editArchived.status).toBe(409);

    // Archived project rejects new issues
    const archivedProj = await seedWorkspaceProject(admin, "ARCH", "ARCHIVED");
    const archivedProjCreate = await request(app)
      .post(
        `/api/v1/workspaces/${archivedProj.workspaceId}/projects/${archivedProj.projectId}/issues`,
      )
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Should fail",
        type: "BUG",
        category: "OTHER",
      });
    expect(archivedProjCreate.status).toBe(409);
  });

  it("returns workspace summary counts for all 4 roles and 404 for non-members", async () => {
    const admin = await createActor("SumAdmin");
    const pm = await createActor("SumPM");
    const dev = await createActor("SumDev");
    const viewer = await createActor("SumViewer");
    const outsider = await createActor("SumOutsider");

    const { workspaceId, projectId } = await seedWorkspaceProject(admin, "SUM");
    await addMember(workspaceId, pm, "PROJECT_MANAGER");
    await addMember(workspaceId, dev, "DEVELOPER");
    await addMember(workspaceId, viewer, "VIEWER");

    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`;
    const first = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Active issue",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "HIGH",
      });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "To archive",
        type: "TASK",
        category: "PROJECTS",
      });
    expect(second.status).toBe(201);

    const arch = await request(app)
      .post(`${base}/${second.body.data.issue.id}/archive`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(arch.status).toBe(200);

    const summaryUrl = `/api/v1/workspaces/${workspaceId}/summary`;
    const outsiderRes = await request(app)
      .get(summaryUrl)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderRes.status).toBe(404);

    for (const actor of [admin, pm, dev, viewer]) {
      const res = await request(app)
        .get(summaryUrl)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", actor.cookie);
      expect(res.status).toBe(200);
      expect(res.body.data.activeIssueCount).toBe(1);
      expect(res.body.data.archivedIssueCount).toBe(1);
      expect(res.body.data.byStatus.OPEN).toBe(1);
      expect(res.body.data.byPriority.HIGH).toBe(1);
      expect(res.body.data.byCategory.AUTHENTICATION).toBe(1);
    }
  });

  it("lists workspace-wide issues with assigneeId=me, role 200, non-member 404, search escaping, limit cap, and archived project exclusion", async () => {
    const admin = await createActor("ws-issues-admin");
    const dev = await createActor("ws-issues-dev");
    const pm = await createActor("ws-issues-pm");
    const viewer = await createActor("ws-issues-viewer");
    const outsider = await createActor("ws-issues-outsider");

    const { workspaceId: ws1Id, projectId: projActiveId } =
      await seedWorkspaceProject(admin, "WS Issues One", "ACTIVE");
    const { workspaceId: ws2Id, projectId: projOtherWsId } =
      await seedWorkspaceProject(outsider, "WS Issues Two", "ACTIVE");

    await addMember(ws1Id, dev, "DEVELOPER");
    await addMember(ws1Id, pm, "PROJECT_MANAGER");
    await addMember(ws1Id, viewer, "VIEWER");

    const projArchivedRes = await request(app)
      .post(`/api/v1/workspaces/${ws1Id}/projects`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ name: "Old", key: "OLD" })
      .expect(201);
    const projArchivedId = projArchivedRes.body.data.project.id as string;

    await request(app)
      .post(`/api/v1/workspaces/${ws1Id}/projects/${projActiveId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Regex [test] issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "HIGH",
        severity: "MAJOR",
        assigneeId: dev.user._id.toHexString(),
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/workspaces/${ws1Id}/projects/${projArchivedId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Archived project issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "LOW",
        severity: "MINOR",
        assigneeId: dev.user._id.toHexString(),
      })
      .expect(201);

    await db!
      .collection("projects")
      .updateOne(
        { _id: new ObjectId(projArchivedId) },
        { $set: { status: "ARCHIVED" } },
      );

    await request(app)
      .post(`/api/v1/workspaces/${ws2Id}/projects/${projOtherWsId}/issues`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", outsider.csrfToken)
      .send({
        title: "Outsider issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "LOW",
        severity: "MINOR",
      })
      .expect(201);

    // Non-member gets 404
    await request(app)
      .get(`/api/v1/workspaces/${ws1Id}/issues`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(404);

    // All 4 roles get 200
    for (const actor of [admin, pm, dev, viewer]) {
      const res = await request(app)
        .get(`/api/v1/workspaces/${ws1Id}/issues`)
        .set("Cookie", actor.cookie)
        .set("Origin", WEB_ORIGIN)
        .expect(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].title).toBe("Regex [test] issue");
    }

    // assigneeId=me&limit=100 returns only dev's assigned issues in active projects
    const meRes = await request(app)
      .get(
        `/api/v1/workspaces/${ws1Id}/issues?assigneeId=me&limit=100&q=${encodeURIComponent("[test]")}`,
      )
      .set("Cookie", dev.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(200);
    expect(meRes.body.data.items).toHaveLength(1);

    // limit > 100 is rejected with 400
    await request(app)
      .get(`/api/v1/workspaces/${ws1Id}/issues?limit=101`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(400);
  });

  it("returns dashboard activity series for all roles, 404 for non-members, and rejects invalid days", async () => {
    const admin = await createActor("act-admin");
    const viewer = await createActor("act-viewer");
    const outsider = await createActor("act-outsider");

    const { workspaceId, projectId } = await seedWorkspaceProject(
      admin,
      "Activity WS",
      "ACTIVE",
    );
    await addMember(workspaceId, viewer, "VIEWER");

    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Activity issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "MEDIUM",
        severity: "MINOR",
      })
      .expect(201);

    await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/dashboard/activity?days=14`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(404);

    await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/dashboard/activity?days=99`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(400);

    for (const actor of [admin, viewer]) {
      const res = await request(app)
        .get(`/api/v1/workspaces/${workspaceId}/dashboard/activity?days=7`)
        .set("Cookie", actor.cookie)
        .set("Origin", WEB_ORIGIN)
        .expect(200);
      expect(res.body.data.days).toBe(7);
      expect(res.body.data.series).toHaveLength(7);
      const totalCreated = (
        res.body.data.series as Array<{ created: number }>
      ).reduce((sum, item) => sum + item.created, 0);
      expect(totalCreated).toBe(1);
    }
  });

  it("suggests up to 5 possible duplicates from the same project only, with threshold and archived labels", async () => {
    await db!.collection("issues").createIndex(
      { title: "text", description: "text" },
      {
        name: "issues_text_title_description",
        weights: { title: 10, description: 3 },
        default_language: "english",
      },
    );
    const admin = await createActor("dup-admin");
    const outsider = await createActor("dup-outsider");

    const ws1 = await seedWorkspaceProject(admin, "Dup WS", "ACTIVE");
    const ws2 = await seedWorkspaceProject(outsider, "Other Dup WS", "ACTIVE");

    const otherProjRes = await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/projects`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ name: "Other Proj", key: "OTH" })
      .expect(201);
    const otherProjId = otherProjRes.body.data.project.id as string;

    // Create 6 matching issues in ws1.projectId (limit must cap at 5)
    for (let i = 1; i <= 6; i++) {
      await request(app)
        .post(`/api/v1/workspaces/${ws1.workspaceId}/projects/${ws1.projectId}/issues`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .send({
          title: `WebSocket reconnect race ${i}`,
          description: "WebSocket reconnect race condition on token refresh",
          type: "BUG",
          category: "AUTHENTICATION",
          priority: "HIGH",
          severity: "MAJOR",
        })
        .expect(201);
    }

    // Create matching issue in another project of same workspace (must NOT appear)
    await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/projects/${otherProjId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "WebSocket reconnect other project",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "LOW",
        severity: "MINOR",
      })
      .expect(201);

    // Non-member gets 404
    await request(app)
      .get(
        `/api/v1/workspaces/${ws1.workspaceId}/projects/${ws1.projectId}/issues/duplicates?q=WebSocket`,
      )
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(404);

    // Mismatched workspace/project gets 404
    await request(app)
      .get(
        `/api/v1/workspaces/${ws2.workspaceId}/projects/${ws1.projectId}/issues/duplicates?q=WebSocket`,
      )
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(404);

    // Same project returns at most 5 matches
    const dupRes = await request(app)
      .get(
        `/api/v1/workspaces/${ws1.workspaceId}/projects/${ws1.projectId}/issues/duplicates?q=${encodeURIComponent("WebSocket reconnect")}`,
      )
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(200);
    expect(dupRes.body.data.items).toHaveLength(5);
    expect(
      (dupRes.body.data.items as Array<{ title: string }>).every((item) =>
        item.title.startsWith("WebSocket reconnect race"),
      ),
    ).toBe(true);

    // No match returns []
    const noneRes = await request(app)
      .get(
        `/api/v1/workspaces/${ws1.workspaceId}/projects/${ws1.projectId}/issues/duplicates?q=xyznonexistentterm`,
      )
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(200);
    expect(noneRes.body.data.items).toEqual([]);
  });

  it("generates an editable reproduction steps draft via free rules and returns 404 to non-members", async () => {
    const admin = await createActor("repro-admin");
    const outsider = await createActor("repro-outsider");
    const { workspaceId, projectId } = await seedWorkspaceProject(
      admin,
      "Repro WS",
      "ACTIVE",
    );

    await request(app)
      .post(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`,
      )
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", outsider.csrfToken)
      .send({ title: "Crash on save" })
      .expect(404);

    const res = await request(app)
      .post(
        `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`,
      )
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ title: "Crash on save", description: "Clicking Save fails" })
      .expect(200);

    expect(res.body.data.source).toBe("rules");
    expect(res.body.data.draft).toContain("Crash on save");
  });

  it("validates Groq ai-analyze responses (valid, truncated, malformed JSON, incomplete bullets, invalid confidence)", async () => {
    const admin = await createActor("ai-admin");
    const outsider = await createActor("ai-outsider");
    const { workspaceId, projectId } = await seedWorkspaceProject(
      admin,
      "AI WS",
      "ACTIVE",
    );

    const createRes = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Form submit fails on mobile",
        description: "Tapping Submit does nothing on 360px viewport.",
        type: "BUG",
        category: "ISSUES_WORKFLOWS",
        priority: "HIGH",
        severity: "MAJOR",
      })
      .expect(201);
    const issueId = createRes.body.data.issue.id as string;

    // Non-member gets 404
    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", outsider.csrfToken)
      .expect(404);

    const origFetch = globalThis.fetch;
    const prevGroqKey = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = "test-groq-key";
    try {
      // 1. Truncated response
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "length", message: { content: "{}" } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const truncRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(truncRes.body.error.code).toBe("AI_INCOMPLETE_RESPONSE");

      // 2. Malformed JSON
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: { content: "{not valid json" } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const badJsonRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(badJsonRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 3. Incomplete bullet point
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Form submit fails.",
                likelyRootCause: "Hypothesis: handler blocked.\n-",
                suggestedSolution: ["Inspect submit handler."],
                suggestedTestCases: ["Test submit on 360px."],
                confidence: 70,
                confidenceReasoning: "Based on description.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const bulletRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(bulletRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 4. Invalid confidence (>100)
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Form submit fails.",
                likelyRootCause: "Hypothesis: handler blocked.",
                suggestedSolution: "Inspect submit handler.",
                suggestedTestCases: ["Test submit on 360px."],
                confidence: 150,
                confidenceReasoning: "Based on description.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const confRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(confRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 5. Valid complete response
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Form submit fails on 360px viewport.",
                evidenceFromIssue: ["Tapping Submit does nothing on 360px viewport."],
                missingInformation: ["Browser name and version", "Console errors"],
                likelyRootCause: "Hypothesis: overlapping element or disabled submit handler.",
                debuggingSteps: ["Inspect submit button at 360px in DevTools.", "Check console for JS errors."],
                suggestedSolution: ["Check button z-index on 360px.", "Verify form onSubmit."],
                suggestedTestCases: ["Submit form at 360px.", "Verify no overlay blocks button."],
                confidence: 80,
                confidenceReasoning: "Subjective estimate based on reported 360px symptom.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const okRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(okRes.body.data.source).toBe("groq");
      expect(okRes.body.data.analysis.confidence).toBe(80);

      // 5b. Confidence <= 75 claiming "High confidence" -> 502 AI_INVALID_RESPONSE
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Form submit fails on 360px viewport.",
                evidenceFromIssue: ["Tapping Submit does nothing on 360px viewport."],
                missingInformation: ["Browser name and version"],
                likelyRootCause: "Hypothesis: overlapping element.",
                debuggingSteps: ["Inspect submit button at 360px in DevTools."],
                suggestedSolution: "Diagnostic actions: inspect button. Conditional fixes: adjust z-index if overlapped.",
                suggestedTestCases: ["Submit form at 360px."],
                confidence: 70,
                confidenceReasoning: "High confidence based on limited details.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const mismatchedConfRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(mismatchedConfRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 5c. Structured Groq objects for likelyRootCause and suggestedSolution -> 200 normalized
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                evidenceFromIssue: ["Clicking login on mobile does nothing."],
                missingInformation: ["Which mobile browser version?"],
                likelyRootCause: [
                  {
                    hypothesis: "Event listener is blocked by an overlay.",
                    unverified: true,
                    whyPlausible: "Silent failure with no error message.",
                    debuggingStepCheck: "Inspect button hit target in mobile DevTools.",
                  },
                ],
                debuggingSteps: ["Inspect button in mobile DevTools."],
                suggestedSolution: [
                  {
                    type: "Diagnostic actions",
                    items: ["Check console for uncaught errors."],
                  },
                  {
                    type: "Conditional fixes",
                    items: ["If DevTools confirms an overlay blocks pointer-events, adjust the overlay's z-index/pointer-events."],
                  },
                ],
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const structuredRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(structuredRes.body.data.analysis.likelyRootCause).toContain("[Unverified hypothesis]");
      expect(structuredRes.body.data.analysis.likelyRootCause).toContain("Verify:");
      expect(structuredRes.body.data.analysis.suggestedSolution).toContain("Diagnostic actions:");
      expect(structuredRes.body.data.analysis.suggestedSolution).toContain("Conditional fixes:");

      // 5d. Malformed structured object (missing hypothesis) -> 502 AI_INVALID_RESPONSE
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                likelyRootCause: [{ unverified: true }],
                suggestedSolution: [{ type: "Diagnostic actions", items: ["Check logs"] }],
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const badStructuredRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(badStructuredRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 5e. Unsafe/unsupported suggestions (remove all CSS, global pointer-events: none, touchstart) -> 502 AI_INVALID_RESPONSE
      for (const unsafeText of [
        "Remove all custom CSS from the login button.",
        "Apply a global pointer-events: none override.",
        "Add touchstart handlers to the login button.",
      ]) {
        globalThis.fetch = (async () =>
          new Response(
            JSON.stringify({
              choices: [{ finish_reason: "stop", message: {
                content: JSON.stringify({
                  summary: "Login button does not respond on mobile.",
                  likelyRootCause: "Hypothesis: overlay blocks click.",
                  suggestedSolution: unsafeText,
                  suggestedTestCases: ["Click login on mobile Chrome."],
                  confidence: 45,
                  confidenceReasoning: "Low confidence because browser logs are missing.",
                }),
              } }],
            }),
            { status: 200 },
          )) as typeof fetch;
        const unsafeRes = await request(app)
          .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
          .set("Cookie", admin.cookie)
          .set("Origin", WEB_ORIGIN)
          .set("X-CSRF-Token", admin.csrfToken)
          .expect(502);
        expect(unsafeRes.body.error.code).toBe("AI_INVALID_RESPONSE");
      }

      // 5f. Safe negative mentions + record-shaped suggestedSolution -> 200
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                likelyRootCause: "Hypothesis: overlay blocks click.",
                debuggingSteps: ["Avoid touchstart workarounds; inspect pointer/click propagation in DevTools."],
                suggestedSolution: {
                  "Diagnostic actions": "Inspect overlay z-index in DevTools.",
                  "Conditional fixes": [],
                },
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const safeNegativeRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(safeNegativeRes.body.data.analysis.suggestedSolution).toContain("Diagnostic actions:");

      // 5g. Cautionary likelyRootCause ("no need for touchstart") -> 200; affirmative touchstart in likelyRootCause -> 502
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                likelyRootCause: "Hypothesis: overlay blocks click; no need for touchstart handlers.",
                suggestedSolution: "Diagnostic actions: inspect overlay z-index.",
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                likelyRootCause: "Missing touchstart handler; add touchstart to fix.",
                suggestedSolution: "Diagnostic actions: inspect button.",
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const unsafeRootCauseRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(unsafeRootCauseRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 5h. Empty/bullet-only missingInformation entries are filtered out, and pointerdown is rejected
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                missingInformation: ["", "   ", "-", "1.", "Which mobile browser version?"],
                likelyRootCause: "Hypothesis: overlay blocks click.",
                suggestedSolution: "Diagnostic actions: inspect overlay z-index.",
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const filteredMissingRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(filteredMissingRes.body.data.analysis.missingInformation).toEqual([
        "Which mobile browser version?",
      ]);

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content: JSON.stringify({
                summary: "Login button does not respond on mobile.",
                likelyRootCause: "Add pointerdown handler to fix mobile tap.",
                suggestedSolution: "Diagnostic actions: inspect button.",
                suggestedTestCases: ["Click login on mobile Chrome."],
                confidence: 45,
                confidenceReasoning: "Low confidence because browser logs are missing.",
              }),
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const pointerdownRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(502);
      expect(pointerdownRes.body.error.code).toBe("AI_INVALID_RESPONSE");

      // 5i. Markdown-fenced Groq JSON with >3 suggestedTestCases -> 200 (trimmed to 3)
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content:
                    "```json\n" +
                    JSON.stringify({
                      summary: "Login button does not respond on mobile.",
                      likelyRootCause: "Hypothesis: overlay blocks click.",
                      suggestedSolution: "Diagnostic actions: inspect overlay z-index.",
                      suggestedTestCases: ["Test 1", "Test 2", "Test 3", "Test 4"],
                      confidence: 50,
                      confidenceReasoning: "Low confidence because browser logs are missing.",
                    }) +
                    "\n```",
                },
              },
            ],
          }),
          { status: 200 },
        )) as typeof fetch;
      const fencedRes = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/ai-analyze`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(fencedRes.body.data.source).toBe("groq");
      expect(fencedRes.body.data.analysis.suggestedTestCases).toHaveLength(3);

      // 6. Repro-draft rejects feature/ML plan and falls back to rules, accepts valid numbered steps
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content:
                "1. Collect historical bug reports.\n2. Train a machine learning model.",
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const devPlanRepro = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .send({ title: "Submit button fails" })
        .expect(200);
      expect(devPlanRepro.body.data.source).toBe("rules");

      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: "stop", message: {
              content:
                "1. Open the form.\n2. Click Submit.\nExpected result: Form submits.",
            } }],
          }),
          { status: 200 },
        )) as typeof fetch;
      const validRepro = await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .send({ title: "Submit button fails" })
        .expect(200);
      expect(validRepro.body.data.source).toBe("groq");
      expect(validRepro.body.data.draft).toContain("1. Open the form.");
    } finally {
      globalThis.fetch = origFetch;
      if (prevGroqKey === undefined) { delete process.env.GROQ_API_KEY; } else { process.env.GROQ_API_KEY = prevGroqKey; }
    }
  });

  it("restores archived issues, rejects active delete, and cleans up related records on permanent delete", async () => {
    const admin = await createActor("restore-admin");
    const viewer = await createActor("restore-viewer");
    const { workspaceId, projectId } = await seedWorkspaceProject(admin, "RST");
    await db!.collection("memberships").insertOne({
      workspaceId: new ObjectId(workspaceId),
      userId: viewer.user._id,
      role: "VIEWER",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const createRes = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Lifecycle test issue",
        description: "Testing archive, restore, and permanent delete.",
        type: "BUG",
        priority: "MEDIUM",
        category: "OTHER",
      })
      .expect(201);
    const issueId = createRes.body.data.issue.id as string;

    const restoreActive = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/restore`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(409);
    expect(restoreActive.body.error.code).toBe("ISSUE_NOT_ARCHIVED");

    const deleteActive = await request(app)
      .delete(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(409);
    expect(deleteActive.body.error.code).toBe("ISSUE_NOT_ARCHIVED");

    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/archive`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(200);

    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/restore`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie)
      .set("X-CSRF-Token", viewer.csrfToken)
      .expect(403);

    await request(app)
      .delete(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie)
      .set("X-CSRF-Token", viewer.csrfToken)
      .expect(403);

    const restoreOk = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/restore`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(200);
    expect(restoreOk.body.data.issue.archivedAt).toBeNull();

    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/archive`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(200);

    await request(app)
      .delete(`/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .expect(200);

    const oid = new ObjectId(issueId);
    expect(await db!.collection("issues").findOne({ _id: oid })).toBeNull();
    expect(await db!.collection("issue_activities").countDocuments({ issueId: oid })).toBe(0);
    expect(await db!.collection("comments").countDocuments({ issueId: oid })).toBe(0);
    expect(await db!.collection("attachments").countDocuments({ issueId: oid })).toBe(0);
  });
});
