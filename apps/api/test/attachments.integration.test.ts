import { randomUUID } from "node:crypto";
import http from "node:http";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MongoClient, ObjectId, type Db } from "mongodb";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createAttachmentRouter } from "../src/attachments/router.js";
import {
  ensureAttachmentIndexes,
  ensureAuthIndexes,
  ensureIssueIndexes,
  ensureWorkspaceProjectIndexes,
  type IssueActivityDocument,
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

const WEB_ORIGIN = "http://127.0.0.1:3000";
const TEST_URI =
  process.env.MONGODB_TEST_URI ??
  "mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0";
const TEST_DATABASE = `bugtrack_attachments_test_${randomUUID().replace(/-/g, "")}`;
const TEST_UPLOAD_DIR = path.join(
  os.tmpdir(),
  `bugtrack_uploads_test_${randomUUID()}`,
);

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

interface Actor {
  user: UserDocument;
  cookie: string;
  csrfToken: string;
}

describe("Phase 7 attachments", () => {
  let client: MongoClient | undefined;
  let db: Db | undefined;

  beforeAll(async () => {
    client = new MongoClient(TEST_URI, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    db = client.db(TEST_DATABASE);
    await ensureAuthIndexes(db);
    await ensureWorkspaceProjectIndexes(db);
    await ensureIssueIndexes(db);
    await ensureAttachmentIndexes(db);
  });

  afterAll(async () => {
    const resolvedUploadDir = path.resolve(TEST_UPLOAD_DIR);
    const resolvedTmpDir = path.resolve(os.tmpdir());
    const rel = path.relative(resolvedTmpDir, resolvedUploadDir);
    if (
      rel &&
      !rel.startsWith("..") &&
      !path.isAbsolute(rel) &&
      path.basename(resolvedUploadDir).startsWith("bugtrack_uploads_test_")
    ) {
      await fsp.rm(resolvedUploadDir, { recursive: true, force: true });
    }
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

  async function seedWorkspaceIssue(
    admin: Actor,
    members: Array<{ actor: Actor; role: WorkspaceRole }>,
    options?: { issueArchived?: boolean; issueBytesUsed?: number },
  ) {
    const now = new Date();
    const workspaceId = new ObjectId();
    const projectId = new ObjectId();
    const issueId = new ObjectId();

    await db!.collection<WorkspaceDocument>("workspaces").insertOne({
      _id: workspaceId,
      name: "Att Workspace",
      slug: `ws-${randomUUID().slice(0, 8)}`,
      ownerId: admin.user._id,
      createdAt: now,
      updatedAt: now,
    });
    await db!.collection<MembershipDocument>("memberships").insertMany([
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
    ]);
    await db!.collection<ProjectDocument>("projects").insertOne({
      _id: projectId,
      workspaceId,
      name: "Att Project",
      key: "ATT",
      normalizedKey: "att",
      createdBy: admin.user._id,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });
    await db!.collection<IssueDocument>("issues").insertOne({
      _id: issueId,
      workspaceId,
      projectId,
      issueKey: "ATT-1",
      title: "Attachment Issue",
      description: "",
      type: "BUG",
      category: "ATTACHMENTS",
      categoryRevision: 0,
      status: "OPEN",
      priority: "MEDIUM",
      severity: "MINOR",
      labels: [],
      reporterId: admin.user._id,
      assigneeId: null,
      version: 1,
      attachmentBytesUsed: options?.issueBytesUsed ?? 0,
      archivedAt: options?.issueArchived ? now : null,
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceId: workspaceId.toHexString(),
      projectId: projectId.toHexString(),
      issueId: issueId.toHexString(),
    };
  }

  function createTestUploadApp() {
    const dir = path.join(os.tmpdir(), `bugtrack_uploads_test_${randomUUID()}`);
    const testApp = createApp(
      undefined,
      WEB_ORIGIN,
      undefined,
      undefined,
      undefined,
      undefined,
      createAttachmentRouter(db!, dir),
    );
    const cleanup = async () => {
      const resolvedUploadDir = path.resolve(dir);
      const resolvedTmpDir = path.resolve(os.tmpdir());
      const rel = path.relative(resolvedTmpDir, resolvedUploadDir);
      if (
        rel &&
        !rel.startsWith("..") &&
        !path.isAbsolute(rel) &&
        path.basename(resolvedUploadDir).startsWith("bugtrack_uploads_test_")
      ) {
        await fsp.rm(resolvedUploadDir, { recursive: true, force: true });
      }
    };
    return { testApp, dir, cleanup };
  }

  it("enforces magic-byte validation, roles, 404 isolation, and download headers", async () => {
    const { testApp, cleanup } = createTestUploadApp();
    try {
    const admin = await createActor("AttAdmin");
    const pm = await createActor("AttPM");
    const dev = await createActor("AttDev");
    const viewer = await createActor("AttViewer");
    const outsider = await createActor("AttOutsider");

    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(admin, [
      { actor: pm, role: "PROJECT_MANAGER" },
      { actor: dev, role: "DEVELOPER" },
      { actor: viewer, role: "VIEWER" },
    ]);

    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`;

    // Outsider gets 404; control: outsider gets 200 on own workspace
    const outsiderList = await request(testApp)
      .get(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(outsiderList.status).toBe(404);

    const own = await seedWorkspaceIssue(outsider, []);
    const ownList = await request(testApp)
      .get(
        `/api/v1/workspaces/${own.workspaceId}/projects/${own.projectId}/issues/${own.issueId}/attachments`,
      )
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", outsider.cookie);
    expect(ownList.status).toBe(200);

    // VIEWER cannot upload (403)
    const viewerUpload = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie)
      .set("X-CSRF-Token", viewer.csrfToken)
      .attach("file", PNG_BYTES, "ok.png");
    expect(viewerUpload.status).toBe(403);

    // Spoofed HTML named .png is rejected (415)
    const spoofedHtml = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .attach("file", Buffer.from("<script>alert(1)</script>"), "evil.png");
    expect(spoofedHtml.status).toBe(415);

    // PDF named .txt is rejected (415)
    const spoofedPdf = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .attach("file", Buffer.from("%PDF-1.4\n"), "doc.txt");
    expect(spoofedPdf.status).toBe(415);

    // Windows executable (MZ) named .png is rejected (400)
    const mzFile = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .attach("file", Buffer.from([0x4d, 0x5a, 0x90, 0x00]), "app.png");
    expect(mzFile.status).toBe(400);

    // ELF executable named .pdf is rejected (400)
    const elfFile = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .attach("file", Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02]), "bin.pdf");
    expect(elfFile.status).toBe(400);

    // NUL byte rejected (400)
    const nulFile = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", dev.cookie)
      .set("X-CSRF-Token", dev.csrfToken)
      .attach("file", Buffer.from([0x41, 0x00, 0x42]), "bad.txt");
    expect(nulFile.status).toBe(400);

    // Valid PNG with path traversal & Windows reserved name
    const validPng = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", pm.cookie)
      .set("X-CSRF-Token", pm.csrfToken)
      .attach("file", PNG_BYTES, "../../CON.png");
    expect(validPng.status).toBe(201);
    expect(validPng.body.data.attachment.mimeType).toBe("image/png");
    expect(validPng.body.data.attachment.originalName).toContain("_CON.png");

    const attId = validPng.body.data.attachment.id as string;

    // Download headers
    const dl = await request(testApp)
      .get(`${base}/${attId}/download`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", viewer.cookie);
    expect(dl.status).toBe(200);
    expect(dl.headers["x-content-type-options"]).toBe("nosniff");
    expect(dl.headers["content-security-policy"]).toBe(
      "sandbox; default-src 'none'",
    );
    expect(dl.headers["content-disposition"]).toContain("attachment;");

    // Delete logs activity
    const del = await request(testApp)
      .delete(`${base}/${attId}`)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(del.status).toBe(200);

    const acts = await db!
      .collection<IssueActivityDocument>("issue_activities")
      .find({ issueId: new ObjectId(issueId) })
      .toArray();
    expect(acts.length).toBeGreaterThanOrEqual(2);
    } finally {
      await cleanup();
    }
  }, 30_000);

  it("enforces atomic quota reservation under concurrent uploads", async () => {
    const { testApp, cleanup } = createTestUploadApp();
    try {
    const admin = await createActor("QuotaAdmin");
    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(
      admin,
      [],
      { issueBytesUsed: 20 * 1024 * 1024 },
    );
    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`;

    const bigBuf = Buffer.concat([PNG_BYTES, Buffer.alloc(4 * 1024 * 1024, 1)]);
    const [r1, r2] = await Promise.all([
      request(testApp)
        .post(base)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin.cookie)
        .set("X-CSRF-Token", admin.csrfToken)
        .attach("file", bigBuf, "one.png"),
      request(testApp)
        .post(base)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin.cookie)
        .set("X-CSRF-Token", admin.csrfToken)
        .attach("file", bigBuf, "two.png"),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    } finally {
      await cleanup();
    }
  }, 30_000);

  it("cleans up DB record, quota, and temp file if move fails after commit", async () => {
    const { testApp, dir, cleanup } = createTestUploadApp();
    try {
    const admin = await createActor("MoveFailAdmin");
    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(
      admin,
      [],
    );
    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`;

    const renameSpy = vi
      .spyOn(fsp, "rename")
      .mockRejectedValueOnce(new Error("Simulated disk move failure"));

    const res = await request(testApp)
      .post(base)
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken)
      .attach("file", PNG_BYTES, "failmove.png");
    renameSpy.mockRestore();

    expect(res.status).toBe(500);

    const issueDoc = await db!
      .collection<IssueDocument>("issues")
      .findOne({ _id: new ObjectId(issueId) });
    expect(issueDoc?.attachmentBytesUsed ?? 0).toBe(0);
    expect(issueDoc?.attachmentCount ?? 0).toBe(0);

    const attCount = await db!
      .collection("attachments")
      .countDocuments({ issueId: new ObjectId(issueId) });
    expect(attCount).toBe(0);

    const tmpFiles = await fsp.readdir(path.join(dir, "tmp"));
    expect(tmpFiles).toHaveLength(0);
    } finally {
      await cleanup();
    }
  }, 30_000);

  it("removes temp file when client aborts upload mid-stream", async () => {
    const { testApp, dir, cleanup } = createTestUploadApp();
    const server = http.createServer(testApp);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    try {
      const admin = await createActor("AbortAdmin");
      const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(
        admin,
        [],
      );
      const addr = server.address() as { port: number };
      const boundary = "----BugTrackAbortBoundary";
      const partialBody =
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="abort.png"\r\n` +
        `Content-Type: image/png\r\n\r\n` +
        `\x89PNG\r\n\x1a\n`;

      await new Promise<void>((resolve) => {
        const req = http.request({
          hostname: "127.0.0.1",
          port: addr.port,
          path: `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`,
          method: "POST",
          headers: {
            Origin: WEB_ORIGIN,
            Cookie: admin.cookie,
            "X-CSRF-Token": admin.csrfToken,
            "Content-Type": `multipart/form-data; boundary=${boundary}`,
            "Content-Length": String(Buffer.byteLength(partialBody) + 1024),
          },
        });
        req.on("error", () => resolve());
        req.on("close", () => resolve());
        req.write(partialBody);
        setTimeout(() => req.destroy(), 20);
      });

      await new Promise((r) => setTimeout(r, 50));
      const tmpFiles = await fsp.readdir(path.join(dir, "tmp"));
      expect(tmpFiles).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await cleanup();
    }
  }, 30_000);

  it("handles R2 upload, download, 404 NoSuchKey, PutObject rollback, and DeleteObject failure", async () => {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const { Readable } = await import("node:stream");
    const r2Objects = new Map<string, Buffer>();
    let failPut = false;
    let failDelete = false;

    const sendSpy = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (cmd) => {
      const name = cmd.constructor.name;
      const input = (cmd as { input?: { Key?: string; Body?: NodeJS.ReadableStream | Buffer } }).input ?? {};
      const key = input.Key ?? "";
      if (name === "PutObjectCommand") {
        if (failPut) throw new Error("R2 PutObject failed");
        const body = input.Body;
        if (Buffer.isBuffer(body)) {
          r2Objects.set(key, body);
        } else if (body) {
          const chunks: Buffer[] = [];
          for await (const chunk of body) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          r2Objects.set(key, Buffer.concat(chunks));
        }
        return {};
      }
      if (name === "GetObjectCommand") {
        const buf = r2Objects.get(key);
        if (!buf) {
          const err = new Error("NoSuchKey") as Error & { name: string; $metadata: { httpStatusCode: number } };
          err.name = "NoSuchKey";
          err.$metadata = { httpStatusCode: 404 };
          throw err;
        }
        return { Body: Readable.from([buf]) };
      }
      if (name === "DeleteObjectCommand") {
        if (failDelete) throw new Error("R2 DeleteObject failed");
        r2Objects.delete(key);
        return {};
      }
      return {};
    });

    process.env.ATTACHMENT_STORAGE = "r2";
    process.env.R2_ACCOUNT_ID = "test-account";
    process.env.R2_ACCESS_KEY_ID = "test-key";
    process.env.R2_SECRET_ACCESS_KEY = "test-secret";
    process.env.R2_BUCKET_NAME = "test-bucket";

    const admin = await createActor("r2-admin");
    const { workspaceId, projectId, issueId } = await seedWorkspaceIssue(admin, []);
    const { testApp, cleanup } = createTestUploadApp();
    const base = `/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`;
    try {
      // 1. Successful R2 upload, download, and delete
      const uploadRes = await request(testApp)
        .post(base)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin.cookie)
        .set("X-CSRF-Token", admin.csrfToken)
        .attach("file", PNG_BYTES, "r2-ok.png")
        .expect(201);
      const attId = uploadRes.body.data.attachment.id as string;
      expect(r2Objects.size).toBe(1);

      const dlRes = await request(testApp)
        .get(`${base}/${attId}/download`)
        .set("Cookie", admin.cookie)
        .expect(200);
      expect(Buffer.from(dlRes.body)).toEqual(PNG_BYTES);

      // 2. Missing R2 object (NoSuchKey) -> 404 RESOURCE_NOT_FOUND
      r2Objects.clear();
      const missingRes = await request(testApp)
        .get(`${base}/${attId}/download`)
        .set("Cookie", admin.cookie)
        .expect(404);
      expect(JSON.parse(Buffer.from(missingRes.body).toString("utf8")).error.code).toBe("RESOURCE_NOT_FOUND");

      // 3. DeleteObject failure -> DB record deleted, 200 returned (logged safely)
      failDelete = true;
      await request(testApp)
        .delete(`${base}/${attId}`)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin.cookie)
        .set("X-CSRF-Token", admin.csrfToken)
        .expect(200);
      expect(await db!.collection("attachments").countDocuments({ issueId: new ObjectId(issueId) })).toBe(0);
      failDelete = false;

      // 4. PutObject failure -> 500 + MongoDB record & quota rolled back
      failPut = true;
      await request(testApp)
        .post(base)
        .set("Origin", WEB_ORIGIN)
        .set("Cookie", admin.cookie)
        .set("X-CSRF-Token", admin.csrfToken)
        .attach("file", PNG_BYTES, "r2-fail.png")
        .expect(500);
      expect(await db!.collection("attachments").countDocuments({ issueId: new ObjectId(issueId) })).toBe(0);
      const ws = await db!.collection("workspaces").findOne({ _id: new ObjectId(workspaceId) });
      expect(ws?.attachmentBytesUsed).toBe(0);
    } finally {
      delete process.env.ATTACHMENT_STORAGE;
      delete process.env.R2_ACCOUNT_ID;
      delete process.env.R2_ACCESS_KEY_ID;
      delete process.env.R2_SECRET_ACCESS_KEY;
      delete process.env.R2_BUCKET_NAME;
      sendSpy.mockRestore();
      await cleanup();
    }
  }, 30_000);
});
