import {
  createReleaseSchema,
  linkReleaseIssueSchema,
  updateReleaseSchema,
} from "@bugtrack/contracts";
import { ObjectId, type Db, type MongoClient } from "mongodb";
import { Router, type Request, type Response } from "express";
import {
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type ReleaseDocument,
  type WorkspaceRole,
} from "../auth/collections.js";
import {
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";

const RELEASE_WRITE_ROLES: readonly WorkspaceRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
];

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
) {
  response.status(status).json({
    success: false,
    error: { code, message },
  });
}

function parseObjectId(raw: string | string[] | undefined): ObjectId | null {
  if (typeof raw !== "string" || !/^[0-9a-fA-F]{24}$/.test(raw)) {
    return null;
  }
  return new ObjectId(raw);
}

function toReleaseDto(doc: ReleaseDocument) {
  return {
    id: doc._id.toHexString(),
    workspaceId: doc.workspaceId.toHexString(),
    version: doc.version,
    name: doc.name,
    notes: doc.notes,
    status: doc.status,
    releaseDate: doc.releaseDate ? doc.releaseDate.toISOString() : null,
    createdBy: doc.createdBy.toHexString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    discardedAt: doc.discardedAt ? doc.discardedAt.toISOString() : null,
    lockVersion: doc.lockVersion,
  };
}

export function createReleaseRouter(db: Db, client: MongoClient) {
  const router = Router();
  const authenticate = createAuthenticate(db);
  const memberships = db.collection<MembershipDocument>("memberships");
  const releases = db.collection<ReleaseDocument>("releases");
  const issues = db.collection<IssueDocument>("issues");
  const activities = db.collection<IssueActivityDocument>("issue_activities");

  async function requireMember(request: Request, response: Response) {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
      return null;
    }
    const workspaceId = parseObjectId(request.params.workspaceId);
    if (!workspaceId) {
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
    return { auth, workspaceId, membership };
  }

  // GET /workspaces/:workspaceId/releases
  router.get(
    "/workspaces/:workspaceId/releases",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        const page = Math.max(
          1,
          Number.parseInt(String(request.query.page ?? "1"), 10) || 1,
        );
        const limit = Math.min(
          100,
          Math.max(
            1,
            Number.parseInt(String(request.query.limit ?? "20"), 10) || 20,
          ),
        );
        const filter = { workspaceId: ctx.workspaceId, discardedAt: null };
        const skip = (page - 1) * limit;
        const [items, totalItems] = await Promise.all([
          releases
            .find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .toArray(),
          releases.countDocuments(filter),
        ]);
        response.status(200).json({
          success: true,
          message: "Releases loaded.",
          data: {
            items: items.map(toReleaseDto),
            pagination: {
              page,
              limit,
              totalItems,
              totalPages: Math.ceil(totalItems / limit),
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/releases
  router.post(
    "/workspaces/:workspaceId/releases",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can create releases.",
          );
          return;
        }
        const parsed = createReleaseSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid release payload.",
          );
          return;
        }
        const now = new Date();
        const doc: ReleaseDocument = {
          _id: new ObjectId(),
          workspaceId: ctx.workspaceId,
          version: parsed.data.version,
          name: parsed.data.name,
          notes: parsed.data.notes ?? "",
          status: "DRAFT",
          releaseDate: parsed.data.releaseDate
            ? new Date(parsed.data.releaseDate)
            : null,
          createdBy: ctx.auth.user._id,
          createdAt: now,
          updatedAt: now,
          discardedAt: null,
          lockVersion: 1,
        };
        try {
          await releases.insertOne(doc);
        } catch (err: unknown) {
          if (
            typeof err === "object" &&
            err !== null &&
            "code" in err &&
            (err as { code?: number }).code === 11000
          ) {
            sendError(
              response,
              409,
              "DUPLICATE_RELEASE_VERSION",
              "A release with this version already exists in this workspace.",
            );
            return;
          }
          throw err;
        }
        response.status(201).json({
          success: true,
          message: "Release created.",
          data: { release: toReleaseDto(doc) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/releases/:releaseId
  router.get(
    "/workspaces/:workspaceId/releases/:releaseId",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        const releaseId = parseObjectId(request.params.releaseId);
        if (!releaseId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const release = await releases.findOne({
          _id: releaseId,
          workspaceId: ctx.workspaceId,
        });
        if (!release) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const fixedIssues = await issues
          .find({ workspaceId: ctx.workspaceId, fixedInReleaseId: release._id })
          .sort({ updatedAt: -1 })
          .toArray();
        response.status(200).json({
          success: true,
          message: "Release loaded.",
          data: {
            release: toReleaseDto(release),
            issues: fixedIssues.map((i) => ({
              id: i._id.toHexString(),
              issueKey: i.issueKey,
              title: i.title,
              status: i.status,
              priority: i.priority,
              archivedAt: i.archivedAt ? i.archivedAt.toISOString() : null,
            })),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // PATCH /workspaces/:workspaceId/releases/:releaseId
  router.patch(
    "/workspaces/:workspaceId/releases/:releaseId",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can update releases.",
          );
          return;
        }
        const releaseId = parseObjectId(request.params.releaseId);
        if (!releaseId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const parsed = updateReleaseSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid release update payload.",
          );
          return;
        }
        const existing = await releases.findOne({
          _id: releaseId,
          workspaceId: ctx.workspaceId,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        if (existing.discardedAt) {
          sendError(
            response,
            409,
            "RELEASE_DISCARDED",
            "Discarded releases cannot be edited.",
          );
          return;
        }
        if (
          existing.status === "RELEASED" &&
          parsed.data.version !== undefined &&
          parsed.data.version !== existing.version
        ) {
          sendError(
            response,
            409,
            "RELEASE_LOCKED",
            "A released version cannot be changed.",
          );
          return;
        }
        const setFields: Record<string, unknown> = { updatedAt: new Date() };
        if (parsed.data.version !== undefined)
          setFields.version = parsed.data.version;
        if (parsed.data.name !== undefined) setFields.name = parsed.data.name;
        if (parsed.data.notes !== undefined)
          setFields.notes = parsed.data.notes;
        if (parsed.data.releaseDate !== undefined) {
          setFields.releaseDate = parsed.data.releaseDate
            ? new Date(parsed.data.releaseDate)
            : null;
        }

        try {
          const updated = await releases.findOneAndUpdate(
            {
              _id: releaseId,
              workspaceId: ctx.workspaceId,
              lockVersion: parsed.data.lockVersion,
              discardedAt: null,
            },
            {
              $set: setFields,
              $inc: { lockVersion: 1 },
            },
            { returnDocument: "after" },
          );
          if (!updated) {
            sendError(
              response,
              409,
              "VERSION_CONFLICT",
              "Release was modified by another user.",
            );
            return;
          }
          response.status(200).json({
            success: true,
            message: "Release updated.",
            data: { release: toReleaseDto(updated) },
          });
        } catch (err: unknown) {
          if (
            typeof err === "object" &&
            err !== null &&
            "code" in err &&
            (err as { code?: number }).code === 11000
          ) {
            sendError(
              response,
              409,
              "DUPLICATE_RELEASE_VERSION",
              "A release with this version already exists in this workspace.",
            );
            return;
          }
          throw err;
        }
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/releases/:releaseId/release
  router.post(
    "/workspaces/:workspaceId/releases/:releaseId/release",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can mark releases as released.",
          );
          return;
        }
        const releaseId = parseObjectId(request.params.releaseId);
        if (!releaseId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const existing = await releases.findOne({
          _id: releaseId,
          workspaceId: ctx.workspaceId,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        if (existing.discardedAt) {
          sendError(
            response,
            409,
            "RELEASE_DISCARDED",
            "Discarded releases cannot be released.",
          );
          return;
        }
        const now = new Date();
        const updated = await releases.findOneAndUpdate(
          {
            _id: releaseId,
            workspaceId: ctx.workspaceId,
            discardedAt: null,
          },
          {
            $set: {
              status: "RELEASED",
              releaseDate: existing.releaseDate ?? now,
              updatedAt: now,
            },
            $inc: { lockVersion: 1 },
          },
          { returnDocument: "after" },
        );
        if (!updated) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        response.status(200).json({
          success: true,
          message: "Release marked as released.",
          data: { release: toReleaseDto(updated) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/releases/:releaseId/discard
  router.post(
    "/workspaces/:workspaceId/releases/:releaseId/discard",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can discard draft releases.",
          );
          return;
        }
        const releaseId = parseObjectId(request.params.releaseId);
        if (!releaseId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const existing = await releases.findOne({
          _id: releaseId,
          workspaceId: ctx.workspaceId,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        if (existing.status === "RELEASED") {
          sendError(
            response,
            409,
            "RELEASE_LOCKED",
            "Released versions cannot be discarded.",
          );
          return;
        }
        const now = new Date();
        const updated = await releases.findOneAndUpdate(
          { _id: releaseId, workspaceId: ctx.workspaceId, status: "DRAFT" },
          { $set: { discardedAt: now, updatedAt: now }, $inc: { lockVersion: 1 } },
          { returnDocument: "after" },
        );
        if (!updated) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        response.status(200).json({
          success: true,
          message: "Draft release discarded.",
          data: { release: toReleaseDto(updated) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/releases/:releaseId/issues
  router.post(
    "/workspaces/:workspaceId/releases/:releaseId/issues",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can link issues to releases.",
          );
          return;
        }
        const releaseId = parseObjectId(request.params.releaseId);
        if (!releaseId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const parsed = linkReleaseIssueSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid issueId payload.",
          );
          return;
        }
        const issueId = new ObjectId(parsed.data.issueId);
        const session = client.startSession();
        let outcome: { status: number; code: string; message: string } | null =
          null;
        try {
          await session.withTransaction(async () => {
            const release = await releases.findOne(
              { _id: releaseId, workspaceId: ctx.workspaceId },
              { session },
            );
            if (!release || release.discardedAt) {
              outcome = {
                status: 404,
                code: "RESOURCE_NOT_FOUND",
                message: "Resource not found.",
              };
              return;
            }
            const issue = await issues.findOne(
              { _id: issueId, workspaceId: ctx.workspaceId },
              { session },
            );
            if (!issue) {
              outcome = {
                status: 404,
                code: "RESOURCE_NOT_FOUND",
                message: "Resource not found.",
              };
              return;
            }
            if (issue.archivedAt) {
              outcome = {
                status: 409,
                code: "ISSUE_ARCHIVED",
                message: "Archived issues cannot be linked to releases.",
              };
              return;
            }
            const now = new Date();
            await issues.updateOne(
              { _id: issue._id, workspaceId: ctx.workspaceId },
              {
                $set: { fixedInReleaseId: release._id, updatedAt: now },
                $inc: { version: 1 },
              },
              { session },
            );
            await activities.insertOne(
              {
                _id: new ObjectId(),
                workspaceId: ctx.workspaceId,
                projectId: issue.projectId,
                issueId: issue._id,
                actorId: ctx.auth.user._id,
                action: "UPDATED",
                changes: [
                  {
                    field: "fixedInRelease",
                    oldValue: issue.fixedInReleaseId?.toHexString() ?? null,
                    newValue: `fixed in ${release.version}`,
                  },
                ],
                createdAt: now,
              },
              { session },
            );
          });
        } finally {
          await session.endSession();
        }
        if (outcome !== null) {
          const err = outcome as { status: number; code: string; message: string };
          sendError(response, err.status, err.code, err.message);
          return;
        }
        response.status(200).json({
          success: true,
          message: "Issue linked to release.",
          data: {},
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // DELETE /workspaces/:workspaceId/releases/:releaseId/issues/:issueId
  router.delete(
    "/workspaces/:workspaceId/releases/:releaseId/issues/:issueId",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const ctx = await requireMember(request, response);
        if (!ctx) return;
        if (!RELEASE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only ADMIN and PROJECT_MANAGER can unlink issues from releases.",
          );
          return;
        }
        const releaseId = parseObjectId(request.params.releaseId);
        const issueId = parseObjectId(request.params.issueId);
        if (!releaseId || !issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const session = client.startSession();
        let outcome: { status: number; code: string; message: string } | null =
          null;
        try {
          await session.withTransaction(async () => {
            const release = await releases.findOne(
              { _id: releaseId, workspaceId: ctx.workspaceId },
              { session },
            );
            if (!release || release.discardedAt) {
              outcome = {
                status: 404,
                code: "RESOURCE_NOT_FOUND",
                message: "Resource not found.",
              };
              return;
            }
            const issue = await issues.findOne(
              { _id: issueId, workspaceId: ctx.workspaceId },
              { session },
            );
            if (!issue) {
              outcome = {
                status: 404,
                code: "RESOURCE_NOT_FOUND",
                message: "Resource not found.",
              };
              return;
            }
            if (issue.archivedAt) {
              outcome = {
                status: 409,
                code: "ISSUE_ARCHIVED",
                message: "Archived issues cannot be unlinked from releases.",
              };
              return;
            }
            const now = new Date();
            await issues.updateOne(
              { _id: issue._id, workspaceId: ctx.workspaceId },
              {
                $set: { fixedInReleaseId: null, updatedAt: now },
                $inc: { version: 1 },
              },
              { session },
            );
            await activities.insertOne(
              {
                _id: new ObjectId(),
                workspaceId: ctx.workspaceId,
                projectId: issue.projectId,
                issueId: issue._id,
                actorId: ctx.auth.user._id,
                action: "UPDATED",
                changes: [
                  {
                    field: "fixedInRelease",
                    oldValue: `fixed in ${release.version}`,
                    newValue: null,
                  },
                ],
                createdAt: now,
              },
              { session },
            );
          });
        } finally {
          await session.endSession();
        }
        if (outcome !== null) {
          const err = outcome as { status: number; code: string; message: string };
          sendError(response, err.status, err.code, err.message);
          return;
        }
        response.status(200).json({
          success: true,
          message: "Issue unlinked from release.",
          data: {},
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
