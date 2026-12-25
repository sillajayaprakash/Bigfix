import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { buildApp } from "../src/build-app.js";
import { ensureAuthIndexes, type MembershipDocument, type UserDocument, type WorkspaceRole } from "../src/auth/collections.js";

const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/?replicaSet=rs0";
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://127.0.0.1:3000";
const COOKIE_NAME = "__Host-bugtrack.sid";

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
}

describe("Stage 4 releases", () => {
  let client: MongoClient;
  let db: Db;
  let app: Express;
  const dbName = `bugtrack_releases_test_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(dbName);
    await ensureAuthIndexes(db);
    await db
      .collection("releases")
      .createIndex({ workspaceId: 1, version: 1 }, { unique: true });
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  beforeEach(async () => {
    const collections = await db.listCollections().toArray();
    for (const c of collections) {
      await db.collection(c.name).deleteMany({});
    }
    app = buildApp(db, {
      encryptionKey: Buffer.alloc(32, 1),
      webOrigin: WEB_ORIGIN,
      emailDeliveryConfigured: false,
      rateLimitMax: 500,
    });
  });

  async function createActor(label: string): Promise<Actor> {
    const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
    const password = "Password123456!";
    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", WEB_ORIGIN)
      .send({ name: label, email, password })
      .expect(201);

    await db
      .collection("users")
      .updateOne({ email }, { $set: { isEmailVerified: true } });

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", WEB_ORIGIN)
      .send({ email, password })
      .expect(200);

    const user = (await db
      .collection<UserDocument>("users")
      .findOne({ email }))!;
    const setCookie = loginRes.headers["set-cookie"] as string[] | undefined;
    const sidCookie =
      setCookie?.find((c) => c.startsWith(`${COOKIE_NAME}=`))?.split(";")[0] ??
      "";
    return {
      user,
      cookie: sidCookie,
      csrfToken: loginRes.body.data.csrfToken as string,
    };
  }

  async function seedWorkspace(owner: Actor, name: string) {
    const wsRes = await request(app)
      .post("/api/v1/workspaces")
      .set("Cookie", owner.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ name })
      .expect(201);
    const workspaceId = wsRes.body.data.workspace.id as string;
    const projRes = await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/projects`)
      .set("Cookie", owner.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ name: `${name} Proj`, key: "REL" })
      .expect(201);
    return { workspaceId, projectId: projRes.body.data.project.id as string };
  }

  async function addMember(
    workspaceId: string,
    actor: Actor,
    role: WorkspaceRole,
  ) {
    await db.collection<MembershipDocument>("memberships").insertOne({
      _id: new ObjectId(),
      workspaceId: new ObjectId(workspaceId),
      userId: actor.user._id,
      role,
      joinedAt: new Date(),
    });
  }

  it("enforces role permissions, non-member 404, optimistic lock, and duplicate version race", async () => {
    const admin = await createActor("rel-admin");
    const pm = await createActor("rel-pm");
    const dev = await createActor("rel-dev");
    const viewer = await createActor("rel-viewer");
    const outsider = await createActor("rel-outsider");

    const { workspaceId } = await seedWorkspace(admin, "Release WS");
    await addMember(workspaceId, pm, "PROJECT_MANAGER");
    await addMember(workspaceId, dev, "DEVELOPER");
    await addMember(workspaceId, viewer, "VIEWER");

    // Non-member gets 404
    await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/releases`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(404);

    // DEVELOPER and VIEWER get 403 on write
    for (const actor of [dev, viewer]) {
      await request(app)
        .post(`/api/v1/workspaces/${workspaceId}/releases`)
        .set("Cookie", actor.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", actor.csrfToken)
        .send({ version: "v1.0.0", name: "Denied" })
        .expect(403);
    }

    // Duplicate version race: exactly one 201 and one 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/workspaces/${workspaceId}/releases`)
        .set("Cookie", admin.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", admin.csrfToken)
        .send({ version: "v1.0.0", name: "First" }),
      request(app)
        .post(`/api/v1/workspaces/${workspaceId}/releases`)
        .set("Cookie", pm.cookie)
        .set("Origin", WEB_ORIGIN)
        .set("X-CSRF-Token", pm.csrfToken)
        .send({ version: "v1.0.0", name: "Second" }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const listRes = await request(app)
      .get(`/api/v1/workspaces/${workspaceId}/releases`)
      .set("Cookie", viewer.cookie)
      .set("Origin", WEB_ORIGIN)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);
    const releaseId = listRes.body.data.items[0].id as string;

    // Optimistic lockVersion conflict
    await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/releases/${releaseId}`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ name: "Updated", lockVersion: 99 })
      .expect(409);

    // Mark released, then version cannot change
    await request(app)
      .post(`/api/v1/workspaces/${workspaceId}/releases/${releaseId}/release`)
      .set("Cookie", pm.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", pm.csrfToken)
      .expect(200);

    await request(app)
      .patch(`/api/v1/workspaces/${workspaceId}/releases/${releaseId}`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ version: "v1.0.1", lockVersion: 2 })
      .expect(409);
  });

  it("links issues with activity entry, blocks archived issues and cross-workspace links", async () => {
    const admin = await createActor("link-admin");
    const outsider = await createActor("link-outsider");

    const ws1 = await seedWorkspace(admin, "Link WS 1");
    const ws2 = await seedWorkspace(outsider, "Link WS 2");

    const relRes = await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/releases`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ version: "v1.2.0", name: "Release 1.2" })
      .expect(201);
    const releaseId = relRes.body.data.release.id as string;

    const iss1Res = await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/projects/${ws1.projectId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({
        title: "Active issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "HIGH",
        severity: "MAJOR",
      })
      .expect(201);
    const iss1Id = iss1Res.body.data.issue.id as string;

    const issOtherRes = await request(app)
      .post(`/api/v1/workspaces/${ws2.workspaceId}/projects/${ws2.projectId}/issues`)
      .set("Cookie", outsider.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", outsider.csrfToken)
      .send({
        title: "Other WS issue",
        description: "desc",
        type: "BUG",
        category: "AUTHENTICATION",
        priority: "LOW",
        severity: "MINOR",
      })
      .expect(201);
    const issOtherId = issOtherRes.body.data.issue.id as string;

    // Cross-workspace link returns 404
    await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/releases/${releaseId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ issueId: issOtherId })
      .expect(404);

    // Link active issue -> 200 and writes activity entry
    await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/releases/${releaseId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ issueId: iss1Id })
      .expect(200);

    const activity = await db.collection("issue_activities").findOne({
      issueId: new ObjectId(iss1Id),
      "changes.newValue": "fixed in v1.2.0",
    });
    expect(activity).not.toBeNull();

    // Archived issue cannot be linked (409)
    await db
      .collection("issues")
      .updateOne({ _id: new ObjectId(iss1Id) }, { $set: { archivedAt: new Date() } });
    await request(app)
      .post(`/api/v1/workspaces/${ws1.workspaceId}/releases/${releaseId}/issues`)
      .set("Cookie", admin.cookie)
      .set("Origin", WEB_ORIGIN)
      .set("X-CSRF-Token", admin.csrfToken)
      .send({ issueId: iss1Id })
      .expect(409);
  });
});
