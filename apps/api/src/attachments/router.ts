import { randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ObjectId, type Db } from "mongodb";
import multer from "multer";
import { Router, type Request, type Response } from "express";
import { createAttachmentStorage } from "./storage.js";
import {
  type AttachmentDocument,
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type ProjectDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../auth/collections.js";
import {
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ISSUE_FILES = 10;
export const MAX_ISSUE_BYTES = 25 * 1024 * 1024;
export const MAX_WORKSPACE_BYTES = 100 * 1024 * 1024;

const WRITE_ROLES: readonly WorkspaceRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
  "DEVELOPER",
];

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

const ALLOWED_EXTENSIONS_BY_MIME: Record<string, readonly string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
  "text/plain": [".txt", ".log", ".md"],
};

export function getDefaultUploadDir(): string {
  return (
    process.env.UPLOAD_DIR ??
    path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "BugTrack", "uploads")
  );
}

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName.replace(/[/\\]/g, "_"));
  let cleaned = base
    .replace(/[\r\n\0<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    cleaned = "attachment.bin";
  }
  if (WINDOWS_RESERVED.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned.slice(0, 100);
}

export async function detectAndValidateFileType(
  filePath: string,
): Promise<string | null> {
  const handle = await fsp.open(filePath, "r");
  try {
    const header = Buffer.alloc(16);
    const { bytesRead } = await handle.read(header, 0, 16, 0);
    if (bytesRead === 0) return null;

    if (
      bytesRead >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    ) {
      return "image/png";
    }
    if (
      bytesRead >= 3 &&
      header[0] === 0xff &&
      header[1] === 0xd8 &&
      header[2] === 0xff
    ) {
      return "image/jpeg";
    }
    if (
      bytesRead >= 12 &&
      header.subarray(0, 4).toString("ascii") === "RIFF" &&
      header.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
    if (bytesRead >= 5 && header.subarray(0, 5).toString("ascii") === "%PDF-") {
      return "application/pdf";
    }
  } finally {
    await handle.close();
  }

  // Fallback: validate as plain UTF-8 text without NUL or control bytes
  const buf = await fsp.readFile(filePath);
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoder.decode(buf);
  } catch {
    return null;
  }
  for (const byte of buf) {
    if (byte === 0x00) return null;
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      return null;
    }
  }
  return "text/plain";
}

export async function cleanupStaleTempFiles(uploadDir: string): Promise<void> {
  const tmpDir = path.join(uploadDir, "tmp");
  try {
    const entries = await fsp.readdir(tmpDir, { withFileTypes: true });
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(tmpDir, entry.name);
      const stat = await fsp.stat(fullPath);
      if (stat.mtimeMs < cutoff) {
        await fsp.unlink(fullPath).catch(() => {});
      }
    }
  } catch {
    // Ignore if tmpDir does not exist yet
  }
}

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
): void {
  response.status(status).json({
    success: false,
    message,
    error: { code },
  });
}

function parseObjectId(value: string | string[] | undefined): ObjectId | null {
  if (typeof value !== "string" || !ObjectId.isValid(value)) return null;
  return new ObjectId(value);
}

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function createAttachmentRouter(
  db: Db,
  uploadDir = getDefaultUploadDir(),
): Router {
  const router = Router();
  const authenticate = createAuthenticate(db);
  const csrf = requireCsrf;
  const tmpDir = path.join(uploadDir, "tmp");
  const storage = createAttachmentStorage(uploadDir);

  fs.mkdirSync(tmpDir, { recursive: true });

  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const memberships = db.collection<MembershipDocument>("memberships");
  const projects = db.collection<ProjectDocument>("projects");
  const issues = db.collection<IssueDocument>("issues");
  const attachments = db.collection<AttachmentDocument>("attachments");
  const activities = db.collection<IssueActivityDocument>("issue_activities");

  const uploadRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (request, response) => {
      const auth = getAuthContext(response);
      return (
        auth?.user._id.toHexString() ??
        ipKeyGenerator(request.ip ?? "127.0.0.1")
      );
    },
    handler: (_request, response) => {
      sendError(
        response,
        429,
        "RATE_LIMITED",
        "Too many uploads. Please wait a minute.",
      );
    },
  });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        fs.mkdirSync(tmpDir, { recursive: true });
        cb(null, tmpDir);
      },
      filename: (_req, _file, cb) => {
        cb(null, `${randomUUID()}.tmp`);
      },
    }),
    limits: {
      fileSize: MAX_FILE_BYTES,
      files: 1,
      fields: 0,
      parts: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (!file.originalname) {
        cb(null, false);
        return;
      }
      cb(null, true);
    },
  });

  async function requireIssueContext(request: Request, response: Response) {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
      return null;
    }
    const workspaceId = parseObjectId(request.params.workspaceId);
    const projectId = parseObjectId(request.params.projectId);
    const issueId = parseObjectId(request.params.issueId);
    if (!workspaceId || !projectId || !issueId) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }
    const membership = await memberships.findOne({
      workspaceId,
      userId: auth.user._id,
    });
    if (!membership) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }
    const [workspace, project, issue] = await Promise.all([
      workspaces.findOne({ _id: workspaceId }),
      projects.findOne({ _id: projectId, workspaceId }),
      issues.findOne({ _id: issueId, projectId, workspaceId }),
    ]);
    if (!workspace || !project || !issue) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }
    return { user: auth.user, membership, project, issue };
  }

  // GET /workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        const items = await attachments
          .find({
            workspaceId: ctx.issue.workspaceId,
            projectId: ctx.issue.projectId,
            issueId: ctx.issue._id,
          })
          .sort({ createdAt: 1 })
          .toArray();

        response.status(200).json({
          success: true,
          data: {
            items: items.map((a) => ({
              id: a._id.toHexString(),
              originalName: a.originalName,
              mimeType: a.mimeType,
              fileSize: a.fileSize,
              scanStatus: a.scanStatus,
              uploadedBy: a.uploadedBy.toHexString(),
              createdAt: a.createdAt.toISOString(),
            })),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments",
    authenticate,
    csrf,
    uploadRateLimiter,
    async (request, response, next) => {
      let tempPath: string | undefined;
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        if (!WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to upload attachments.",
          );
          return;
        }
        if (ctx.project.status === "ARCHIVED" || ctx.issue.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Archived issues or projects are read-only.",
          );
          return;
        }

        await new Promise<void>((resolve, reject) => {
          const onClose = () => {
            if (!request.complete && request.file?.path) {
              void fsp.unlink(request.file.path).catch(() => {});
            }
          };
          request.once("close", onClose);
          upload.single("file")(request, response, (err: unknown) => {
            request.off("close", onClose);
            if (err) reject(err);
            else resolve();
          });
        });

        if (!request.file) {
          sendError(response, 400, "MISSING_FILE", "No file uploaded.");
          return;
        }
        tempPath = request.file.path;

        const detectedMime = await detectAndValidateFileType(tempPath);
        if (!detectedMime) {
          await fsp.unlink(tempPath).catch(() => {});
          sendError(
            response,
            400,
            "UNSUPPORTED_FILE_TYPE",
            "Unsupported or invalid file content.",
          );
          return;
        }

        const originalName = sanitizeFilename(request.file.originalname);
        const ext = path.extname(originalName).toLowerCase();
        const allowedExts = ALLOWED_EXTENSIONS_BY_MIME[detectedMime] ?? [];
        if (!allowedExts.includes(ext)) {
          await fsp.unlink(tempPath).catch(() => {});
          sendError(
            response,
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "File extension does not match detected file content.",
          );
          return;
        }

        const fileSize = request.file.size;
        const storageName = `${randomUUID()}.bin`;
        const now = new Date();
        const attachmentId = new ObjectId();

        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            const wsUpdated = await workspaces.findOneAndUpdate(
              {
                _id: ctx.issue.workspaceId,
                $or: [
                  { attachmentBytesUsed: { $exists: false } },
                  {
                    attachmentBytesUsed: {
                      $lte: MAX_WORKSPACE_BYTES - fileSize,
                    },
                  },
                ],
              },
              { $inc: { attachmentBytesUsed: fileSize } },
              { session },
            );
            if (!wsUpdated) {
              throw new HttpError(
                409,
                "WORKSPACE_QUOTA_EXCEEDED",
                "Workspace attachment storage quota exceeded.",
              );
            }

            const issueUpdated = await issues.findOneAndUpdate(
              {
                _id: ctx.issue._id,
                archivedAt: null,
                $and: [
                  {
                    $or: [
                      { attachmentCount: { $exists: false } },
                      { attachmentCount: { $lt: MAX_ISSUE_FILES } },
                    ],
                  },
                  {
                    $or: [
                      { attachmentBytesUsed: { $exists: false } },
                      {
                        attachmentBytesUsed: {
                          $lte: MAX_ISSUE_BYTES - fileSize,
                        },
                      },
                    ],
                  },
                ],
              },
              {
                $inc: {
                  attachmentCount: 1,
                  attachmentBytesUsed: fileSize,
                },
              },
              { session },
            );
            if (!issueUpdated) {
              throw new HttpError(
                409,
                "ISSUE_QUOTA_EXCEEDED",
                "Issue attachment limit exceeded.",
              );
            }

            await attachments.insertOne(
              {
                _id: attachmentId,
                workspaceId: ctx.issue.workspaceId,
                projectId: ctx.issue.projectId,
                issueId: ctx.issue._id,
                uploadedBy: ctx.user._id,
                originalName,
                storageName,
                mimeType: detectedMime,
                fileSize,
                scanStatus: "DEFERRED",
                createdAt: now,
              },
              { session },
            );

            await activities.insertOne(
              {
                _id: new ObjectId(),
                workspaceId: ctx.issue.workspaceId,
                projectId: ctx.issue.projectId,
                issueId: ctx.issue._id,
                actorId: ctx.user._id,
                action: "UPDATED",
                changes: [
                  {
                    field: "attachments",
                    oldValue: null,
                    newValue: originalName,
                  },
                ],
                createdAt: now,
              },
              { session },
            );
          });
        } catch (error) {
          if (tempPath) await fsp.unlink(tempPath).catch(() => {});
          if (error instanceof HttpError) {
            sendError(response, error.status, error.code, error.message);
            return;
          }
          throw error;
        } finally {
          await session.endSession();
        }

        try {
          await storage.put(tempPath!, storageName, detectedMime);
          tempPath = undefined;
        } catch (moveError) {
          if (tempPath) await fsp.unlink(tempPath).catch(() => {});
          await Promise.all([
            attachments.deleteOne({ _id: attachmentId }),
            workspaces.updateOne(
              { _id: ctx.issue.workspaceId },
              { $inc: { attachmentBytesUsed: -fileSize } },
            ),
            issues.updateOne(
              { _id: ctx.issue._id },
              {
                $inc: {
                  attachmentCount: -1,
                  attachmentBytesUsed: -fileSize,
                },
              },
            ),
          ]);
          throw moveError;
        }

        response.status(201).json({
          success: true,
          data: {
            attachment: {
              id: attachmentId.toHexString(),
              originalName,
              mimeType: detectedMime,
              fileSize,
              scanStatus: "DEFERRED",
              uploadedBy: ctx.user._id.toHexString(),
              createdAt: now.toISOString(),
            },
          },
        });
      } catch (error) {
        if (tempPath) await fsp.unlink(tempPath).catch(() => {});
        if (error instanceof multer.MulterError) {
          sendError(response, 400, "UPLOAD_ERROR", error.message);
          return;
        }
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments/:attachmentId/download
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments/:attachmentId/download",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        const attachmentId = parseObjectId(request.params.attachmentId);
        if (!attachmentId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const doc = await attachments.findOne({
          _id: attachmentId,
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
        });
        if (!doc) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        if (storage.kind === "local") {
          const filePath = path.join(uploadDir, doc.storageName);
          if (!fs.existsSync(filePath)) {
            sendError(response, 404, "RESOURCE_NOT_FOUND", "File not found.");
            return;
          }
        }

        const encoded = encodeURIComponent(doc.originalName);
        response.setHeader("Content-Type", doc.mimeType);
        response.setHeader(
          "Content-Disposition",
          `attachment; filename="${doc.originalName.replace(/"/g, "_")}"; filename*=UTF-8''${encoded}`,
        );
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader(
          "Content-Security-Policy",
          "sandbox; default-src 'none'",
        );
        response.setHeader("Cache-Control", "private, no-store");
        response.setHeader("Accept-Ranges", "none");

        try {
          await storage.send(response, doc.storageName);
        } catch (err: unknown) {
          const s3Err = err as { name?: string; $metadata?: { httpStatusCode?: number } };
          const isMissing =
            s3Err?.name === "NoSuchKey" ||
            s3Err?.name === "NotFound" ||
            s3Err?.$metadata?.httpStatusCode === 404;
          if (isMissing && !response.headersSent) {
            sendError(response, 404, "RESOURCE_NOT_FOUND", "File not found.");
            return;
          }
          throw err;
        }
      } catch (error) {
        next(error);
      }
    },
  );

  // DELETE /workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments/:attachmentId
  router.delete(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/attachments/:attachmentId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        if (!WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to delete attachments.",
          );
          return;
        }
        if (ctx.project.status === "ARCHIVED" || ctx.issue.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Archived issues or projects are read-only.",
          );
          return;
        }

        const attachmentId = parseObjectId(request.params.attachmentId);
        if (!attachmentId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const existing = await attachments.findOne({
          _id: attachmentId,
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const isUploader = existing.uploadedBy.equals(ctx.user._id);
        if (!isUploader && ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only the uploader or an ADMIN can delete this attachment.",
          );
          return;
        }

        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            await attachments.deleteOne({ _id: existing._id }, { session });
            await workspaces.updateOne(
              { _id: existing.workspaceId },
              { $inc: { attachmentBytesUsed: -existing.fileSize } },
              { session },
            );
            await issues.updateOne(
              { _id: existing.issueId },
              {
                $inc: {
                  attachmentCount: -1,
                  attachmentBytesUsed: -existing.fileSize,
                },
              },
              { session },
            );
            await activities.insertOne(
              {
                _id: new ObjectId(),
                workspaceId: existing.workspaceId,
                projectId: existing.projectId,
                issueId: existing.issueId,
                actorId: ctx.user._id,
                action: "UPDATED",
                changes: [
                  {
                    field: "attachments",
                    oldValue: existing.originalName,
                    newValue: null,
                  },
                ],
                createdAt: new Date(),
              },
              { session },
            );
          });
        } finally {
          await session.endSession();
        }

        await storage.remove(existing.storageName).catch((err: unknown) => {
          console.error("Failed to remove attachment from storage", {
            errorType: err instanceof Error ? err.name : "UnknownUnlinkError",
          });
        });

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
