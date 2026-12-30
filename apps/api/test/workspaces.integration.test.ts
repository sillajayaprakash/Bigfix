import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { buildApp } from "../src/build-app.js";
import {
  ensureAuthIndexes,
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
const TEST_DATABASE = `bugtrack_workspaces_test_${randomUUID().replace(/-/g, "")}`;

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
}

describe("workspaces and projects", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    await ensureWorkspaceProjectIndexes(db);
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
      email: `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID()}@example.test`,
      passwordHash: "test-only",
      isEmailVerified: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const rawToken = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const session: SessionDocument = {
      _id: new ObjectId(),
      userId: user._id,
      tokenHash: hashToken(rawToken),
      csrfToken,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      absoluteExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      lastUsedAt: now,
      createdAt: now,
    };
    await db!.collection<UserDocument>("users").insertOne(user);
    await db!.collection<SessionDocument>("sessions").insertOne(session);
    return {
      user,
      cookie: `${SESSION_COOKIE}=${rawToken}`,
      csrfToken,
    };
  }

  async function seedWorkspace(
    ownerId: ObjectId,
    membershipsToCreate: Array<{ userId: ObjectId; role: WorkspaceRole }>,
    slug = `seed-${randomUUID().slice(0, 8)}`,
  ): Promise<WorkspaceDocument> {
    const now = new Date();
    const workspace: WorkspaceDocument = {
      _id: new ObjectId(),
      name: "Seed workspace",
      slug,
      ownerId,
      createdAt: now,
      updatedAt: now,
    };
    await db!.collection<WorkspaceDocument>("workspaces").insertOne(workspace);
    if (membershipsToCreate.length > 0) {
      await db!.collection<MembershipDocument>("memberships").insertMany(
        membershipsToCreate.map(({ userId, role }) => ({
        _id: new ObjectId(),
        workspaceId: workspace._id,
        userId,
        role,
        joinedAt: now,
        })),
      );
    }
    return workspace;
  }

  async function seedProject(
    workspaceId: ObjectId,
    createdBy: ObjectId,
    key = "SAFE",
  ): Promise<ProjectDocument> {
    const now = new Date();
    const project: ProjectDocument = {
      _id: new ObjectId(),
      workspaceId,
      name: "Seed project",
      key,
      normalizedKey: key,
      createdBy,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    };
    await db!.collection<ProjectDocument>("projects").insertOne(project);
    return project;
  }

  function postAs(actor: Actor, path: string, body: Record<string, unknown>) {
    return request(app)
      .post(path)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send(body);
  }

  function patchAs(actor: Actor, path: string, body: Record<string, unknown>) {
    return request(app)
      .patch(path)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .set("X-CSRF-Token", actor.csrfToken)
      .send(body);
  }

  it("creates a workspace and ADMIN membership atomically with a safe unique slug", async () => {
    const actor = await createActor("Creator");
    const occupied = await seedWorkspace(new ObjectId(), [], "design-team");
    expect(occupied.slug).toBe("design-team");

    const created = await postAs(actor, "/api/v1/workspaces", {
      name: "Design Team",
      description: "Local work",
    });

    expect(created.status).toBe(201);
    const workspace = created.body.data.workspace as {
      id: string;
      slug: string;
      ownerId: string;
      role: WorkspaceRole;
    };
    expect(workspace.slug).toMatch(/^[a-z0-9-]{3,40}$/);
    expect(workspace.slug).not.toBe("design-team");
    expect(workspace.ownerId).toBe(actor.user._id.toHexString());
    expect(workspace.role).toBe("ADMIN");
    const member = await db!.collection<MembershipDocument>("memberships").findOne({
      workspaceId: new ObjectId(workspace.id),
      userId: actor.user._id,
    });
    expect(member?.role).toBe("ADMIN");
    expect(
      await db!.collection<WorkspaceDocument>("workspaces").countDocuments({
        _id: new ObjectId(workspace.id),
      }),
    ).toBe(1);
    const updatedWorkspace = await patchAs(
      actor,
      `/api/v1/workspaces/${workspace.id}`,
      { name: "Design Team Updated" },
    );
    expect(updatedWorkspace.status).toBe(200);
    expect(updatedWorkspace.body.data.workspace.slug).toBe(workspace.slug);
  });

  it("derives access from membership and hides other workspaces and projects", async () => {
    const member = await createActor("Member");
    const nonMemberOwner = await createActor("Non-member owner");
    const workspace = await seedWorkspace(nonMemberOwner.user._id, [
      { userId: member.user._id, role: "DEVELOPER" },
    ]);
    const otherWorkspace = await seedWorkspace(nonMemberOwner.user._id, []);
    const visibleProject = await seedProject(workspace._id, nonMemberOwner.user._id);
    const hiddenProject = await seedProject(
      otherWorkspace._id,
      nonMemberOwner.user._id,
      "HIDE",
    );

    const workspaceRead = await request(app)
      .get(`/api/v1/workspaces/${workspace._id.toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    expect(workspaceRead.status).toBe(200);
    expect(workspaceRead.body.data.workspace.ownerId).toBe(
      nonMemberOwner.user._id.toHexString(),
    );

    const workspaceProjectList = await request(app)
      .get(`/api/v1/workspaces/${workspace._id.toHexString()}/projects`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    expect(workspaceProjectList.body.data.items.map((item: { id: string }) => item.id))
      .toEqual([visibleProject._id.toHexString()]);

    const hiddenWorkspaceRead = await request(app)
      .get(`/api/v1/workspaces/${otherWorkspace._id.toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    const ownerWithoutMembershipRead = await request(app)
      .get(`/api/v1/workspaces/${otherWorkspace._id.toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", nonMemberOwner.cookie);
    const missingWorkspaceRead = await request(app)
      .get(`/api/v1/workspaces/${new ObjectId().toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    expect(hiddenWorkspaceRead.status).toBe(404);
    expect(ownerWithoutMembershipRead.status).toBe(404);
    expect(hiddenWorkspaceRead.body.error.code).toBe(
      missingWorkspaceRead.body.error.code,
    );

    const hiddenProjectRead = await request(app)
      .get(`/api/v1/projects/${hiddenProject._id.toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    const creatorWithoutMembershipRead = await request(app)
      .get(`/api/v1/projects/${hiddenProject._id.toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", nonMemberOwner.cookie);
    const missingProjectRead = await request(app)
      .get(`/api/v1/projects/${new ObjectId().toHexString()}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", member.cookie);
    expect(hiddenProjectRead.status).toBe(404);
    expect(creatorWithoutMembershipRead.status).toBe(404);
    expect(hiddenProjectRead.body.error.code).toBe(
      missingProjectRead.body.error.code,
    );
  });

  it.each([
    ["PROJECT_MANAGER", true],
    ["DEVELOPER", false],
    ["VIEWER", false],
  ] as const)(
    "%s can read projects and has project-management permission %s",
    async (role, canManage) => {
      const owner = await createActor(`${role} owner`);
      const actor = await createActor(`${role} actor`);
      const workspace = await seedWorkspace(owner.user._id, [
        { userId: actor.user._id, role },
      ]);
      const existingProject = await seedProject(workspace._id, owner.user._id);

      const read = await request(app)
        .get(`/api/v1/projects/${existingProject._id.toHexString()}`)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", actor.cookie);
      expect(read.status).toBe(200);

      const create = await postAs(
        actor,
        `/api/v1/workspaces/${workspace._id.toHexString()}/projects`,
        { name: "New project", key: "NEW1" },
      );
      expect(create.status).toBe(canManage ? 201 : 403);

      const update = await patchAs(
        actor,
        `/api/v1/projects/${existingProject._id.toHexString()}`,
        { name: "Updated project" },
      );
      expect(update.status).toBe(canManage ? 200 : 403);

      const archive = await postAs(
        actor,
        `/api/v1/projects/${existingProject._id.toHexString()}/archive`,
        {},
      );
      expect(archive.status).toBe(canManage ? 200 : 403);

      const restore = await postAs(
        actor,
        `/api/v1/projects/${existingProject._id.toHexString()}/restore`,
        {},
      );
      expect(restore.status).toBe(canManage ? 200 : 403);

      if (canManage) {
        // Active project cannot be permanently deleted
        const delActive = await request(app)
          .delete(`/api/v1/projects/${existingProject._id.toHexString()}`)
          .set("Origin", WEB_ORIGIN)
          .set("Cookie", actor.cookie)
          .set("X-CSRF-Token", actor.csrfToken);
        expect(delActive.status).toBe(409);

        // Archive then permanently delete
        await postAs(actor, `/api/v1/projects/${existingProject._id.toHexString()}/archive`, {}).expect(200);
        const delArchived = await request(app)
          .delete(`/api/v1/projects/${existingProject._id.toHexString()}`)
          .set("Origin", WEB_ORIGIN)
          .set("Cookie", actor.cookie)
          .set("X-CSRF-Token", actor.csrfToken);
        expect(delArchived.status).toBe(200);
        expect(await db!.collection("projects").findOne({ _id: existingProject._id })).toBeNull();
      }

      const workspaceUpdate = await patchAs(
        actor,
        `/api/v1/workspaces/${workspace._id.toHexString()}`,
        { name: `${role} updated workspace` },
      );
      expect(workspaceUpdate.status).toBe(403);
    },
  );

  it("rejects invalid project keys and duplicate keys within a workspace", async () => {
    const actor = await createActor("Project manager");
    const workspace = await seedWorkspace(actor.user._id, [
      { userId: actor.user._id, role: "PROJECT_MANAGER" },
    ]);

    const invalidKey = await postAs(
      actor,
      `/api/v1/workspaces/${workspace._id.toHexString()}/projects`,
      { name: "Invalid key", key: "1bad" },
    );
    expect(invalidKey.status).toBe(400);

    const first = await postAs(
      actor,
      `/api/v1/workspaces/${workspace._id.toHexString()}/projects`,
      { name: "First", key: "GOOD1" },
    );
    const duplicate = await postAs(
      actor,
      `/api/v1/workspaces/${workspace._id.toHexString()}/projects`,
      { name: "Duplicate", key: "GOOD1" },
    );
    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("PROJECT_KEY_EXISTS");
  });

  it("requires CSRF validation for project mutations", async () => {
    const actor = await createActor("CSRF actor");
    const workspace = await seedWorkspace(actor.user._id, [
      { userId: actor.user._id, role: "ADMIN" },
    ]);
    const response = await request(app)
      .post(`/api/v1/workspaces/${workspace._id.toHexString()}/projects`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", actor.cookie)
      .send({ name: "No token", key: "CSRF" });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_VALIDATION_FAILED");
  });
});
