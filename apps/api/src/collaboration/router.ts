import {
  commentListQuerySchema,
  createCommentSchema,
  notificationListQuerySchema,
  updateCommentSchema,
} from "@bugtrack/contracts";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ObjectId, type Db } from "mongodb";
import { Router, type Request, type Response } from "express";
import {
  type CommentDocument,
  type IssueDocument,
  type MembershipDocument,
  type NotificationDocument,
  type ProjectDocument,
  type UserDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../auth/collections.js";
import {
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";
import type { RealtimeHub } from "../realtime/socket.js";

const COMMENT_WRITE_ROLES: readonly WorkspaceRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
  "DEVELOPER",
];

function sendError(
  response: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  response.status(status).json({
    success: false,
    message,
    error: { code, ...(details === undefined ? {} : { details }) },
  });
}

function validationDetails(issues: { path: PropertyKey[]; message: string }[]) {
  return issues.map((issue) => ({
    path: issue.path.map(String),
    message: issue.message,
  }));
}

function parseObjectId(value: string | string[] | undefined): ObjectId | null {
  if (typeof value !== "string" || !ObjectId.isValid(value)) {
    return null;
  }
  return new ObjectId(value);
}

function toCommentDto(doc: CommentDocument, authorName: string) {
  const deleted = doc.deletedAt !== null;
  return {
    id: doc._id.toHexString(),
    workspaceId: doc.workspaceId.toHexString(),
    projectId: doc.projectId.toHexString(),
    issueId: doc.issueId.toHexString(),
    authorId: doc.authorId.toHexString(),
    authorName,
    content: deleted ? null : doc.content,
    deleted,
    mentionedUserIds: deleted
      ? []
      : doc.mentionedUserIds.map((id) => id.toHexString()),
    editedAt: doc.editedAt ? doc.editedAt.toISOString() : null,
    deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toNotificationDto(doc: NotificationDocument) {
  return {
    id: doc._id.toHexString(),
    workspaceId: doc.workspaceId.toHexString(),
    issueId: doc.issueId.toHexString(),
    commentId: doc.commentId.toHexString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function createCollaborationRouter(
  db: Db,
  realtime?: RealtimeHub,
): Router {
  const router = Router();
  const authenticate = createAuthenticate(db);
  const csrf = requireCsrf;

  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const memberships = db.collection<MembershipDocument>("memberships");
  const projects = db.collection<ProjectDocument>("projects");
  const issues = db.collection<IssueDocument>("issues");
  const users = db.collection<UserDocument>("users");
  const comments = db.collection<CommentDocument>("comments");
  const notifications = db.collection<NotificationDocument>("notifications");

  const commentRateLimiter = rateLimit({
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
        "Too many comments posted. Please wait a minute and try again.",
      );
    },
  });

  async function requireIssueContext(
    request: Request,
    response: Response,
  ): Promise<{
    user: UserDocument;
    membership: MembershipDocument;
    project: ProjectDocument;
    issue: IssueDocument;
  } | null> {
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

  async function requireWorkspaceMembership(
    request: Request,
    response: Response,
  ): Promise<{
    user: UserDocument;
    workspaceId: ObjectId;
    membership: MembershipDocument;
  } | null> {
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
    return { user: auth.user, workspaceId, membership };
  }

  // GET /workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        const parsed = commentListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid query parameters.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const { page, limit } = parsed.data;
        const skip = (page - 1) * limit;
        const filter = {
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
        };

        const [items, total] = await Promise.all([
          comments
            .find(filter)
            .sort({ createdAt: 1 })
            .skip(skip)
            .limit(limit)
            .toArray(),
          comments.countDocuments(filter),
        ]);

        const authorIds = [...new Set(items.map((c) => c.authorId))];
        const authorDocs = await users
          .find({ _id: { $in: authorIds } })
          .toArray();
        const authorMap = new Map(
          authorDocs.map((u) => [u._id.toHexString(), u.name]),
        );

        response.status(200).json({
          success: true,
          data: {
            items: items.map((c) =>
              toCommentDto(c, authorMap.get(c.authorId.toHexString()) ?? "User"),
            ),
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments",
    authenticate,
    csrf,
    commentRateLimiter,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        if (!COMMENT_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to post comments.",
          );
          return;
        }

        if (ctx.project.status === "ARCHIVED") {
          sendError(
            response,
            409,
            "PROJECT_ARCHIVED",
            "Comments on issues in an archived project are read-only.",
          );
          return;
        }

        if (ctx.issue.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Comments on archived issues are read-only.",
          );
          return;
        }

        const parsed = createCommentSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid comment payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const uniqueMentionIds = [
          ...new Set(parsed.data.mentionedUserIds),
        ].map((id) => new ObjectId(id));

        if (uniqueMentionIds.length > 0) {
          const validMembersCount = await memberships.countDocuments({
            workspaceId: ctx.issue.workspaceId,
            userId: { $in: uniqueMentionIds },
          });
          if (validMembersCount !== uniqueMentionIds.length) {
            sendError(
              response,
              400,
              "INVALID_MENTION",
              "All mentioned users must be members of this workspace.",
            );
            return;
          }
        }

        const now = new Date();
        const commentDoc: CommentDocument = {
          _id: new ObjectId(),
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
          authorId: ctx.user._id,
          content: parsed.data.content,
          mentionedUserIds: uniqueMentionIds,
          editedAt: null,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };

        await comments.insertOne(commentDoc);

        // Build notifications: one per recipient, MENTION wins over COMMENT, never notify commenter
        const recipientType = new Map<string, "MENTION" | "COMMENT">();
        const addRecipient = (id: ObjectId | null, type: "MENTION" | "COMMENT") => {
          if (!id || id.equals(ctx.user._id)) return;
          const key = id.toHexString();
          if (type === "MENTION" || !recipientType.has(key)) {
            recipientType.set(key, type);
          }
        };

        addRecipient(ctx.issue.reporterId, "COMMENT");
        addRecipient(ctx.issue.assigneeId, "COMMENT");
        for (const mentionedId of uniqueMentionIds) {
          addRecipient(mentionedId, "MENTION");
        }

        const notificationDocs: NotificationDocument[] = Array.from(
          recipientType.entries(),
        ).map(([recipientId, type]) => ({
          _id: new ObjectId(),
          workspaceId: ctx.issue.workspaceId,
          userId: new ObjectId(recipientId),
          issueId: ctx.issue._id,
          commentId: commentDoc._id,
          type,
          title:
            type === "MENTION"
              ? `Mentioned on ${ctx.issue.issueKey}`
              : `New comment on ${ctx.issue.issueKey}`,
          message:
            type === "MENTION"
              ? `${ctx.user.name} mentioned you on ${ctx.issue.issueKey}.`
              : `${ctx.user.name} commented on ${ctx.issue.issueKey}.`,
          readAt: null,
          createdAt: now,
        }));

        if (notificationDocs.length > 0) {
          await notifications.insertMany(notificationDocs);
        }

        // Emit socket events AFTER DB writes succeed (IDs + event types only)
        if (realtime) {
          realtime.emitToIssue(ctx.issue._id.toHexString(), "comment:created", {
            workspaceId: ctx.issue.workspaceId.toHexString(),
            projectId: ctx.issue.projectId.toHexString(),
            issueId: ctx.issue._id.toHexString(),
            commentId: commentDoc._id.toHexString(),
          });
          for (const notif of notificationDocs) {
            realtime.emitToUser(
              notif.userId.toHexString(),
              "notification:created",
              {
                workspaceId: notif.workspaceId.toHexString(),
                notificationId: notif._id.toHexString(),
              },
            );
          }
        }

        response.status(201).json({
          success: true,
          data: {
            comment: toCommentDto(commentDoc, ctx.user.name),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // PATCH /workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments/:commentId
  router.patch(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments/:commentId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        if (!COMMENT_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to edit comments.",
          );
          return;
        }

        if (ctx.project.status === "ARCHIVED" || ctx.issue.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Comments on archived issues or projects are read-only.",
          );
          return;
        }

        const commentId = parseObjectId(request.params.commentId);
        if (!commentId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const parsed = updateCommentSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid comment payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const existing = await comments.findOne({
          _id: commentId,
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
        });
        if (!existing || existing.deletedAt !== null) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        if (!existing.authorId.equals(ctx.user._id)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You can only edit your own comments.",
          );
          return;
        }

        const now = new Date();
        const updated = await comments.findOneAndUpdate(
          { _id: existing._id, deletedAt: null },
          {
            $set: {
              content: parsed.data.content,
              editedAt: now,
              updatedAt: now,
            },
          },
          { returnDocument: "after" },
        );

        if (updated && realtime) {
          realtime.emitToIssue(ctx.issue._id.toHexString(), "comment:updated", {
            workspaceId: ctx.issue.workspaceId.toHexString(),
            projectId: ctx.issue.projectId.toHexString(),
            issueId: ctx.issue._id.toHexString(),
            commentId: updated._id.toHexString(),
          });
        }

        response.status(200).json({
          success: true,
          data: {
            comment: toCommentDto(updated ?? existing, ctx.user.name),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // DELETE /workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments/:commentId
  router.delete(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/comments/:commentId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireIssueContext(request, response);
        if (!ctx) return;

        if (!COMMENT_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to delete comments.",
          );
          return;
        }

        if (ctx.project.status === "ARCHIVED" || ctx.issue.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Comments on archived issues or projects are read-only.",
          );
          return;
        }

        const commentId = parseObjectId(request.params.commentId);
        if (!commentId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const existing = await comments.findOne({
          _id: commentId,
          workspaceId: ctx.issue.workspaceId,
          projectId: ctx.issue.projectId,
          issueId: ctx.issue._id,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const isAuthor = existing.authorId.equals(ctx.user._id);
        if (!isAuthor && ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only the comment author or an ADMIN can delete this comment.",
          );
          return;
        }

        if (existing.deletedAt === null) {
          const now = new Date();
          await comments.updateOne(
            { _id: existing._id, deletedAt: null },
            { $set: { deletedAt: now, updatedAt: now } },
          );

          if (realtime) {
            realtime.emitToIssue(
              ctx.issue._id.toHexString(),
              "comment:deleted",
              {
                workspaceId: ctx.issue.workspaceId.toHexString(),
                projectId: ctx.issue.projectId.toHexString(),
                issueId: ctx.issue._id.toHexString(),
                commentId: existing._id.toHexString(),
              },
            );
          }
        }

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/notifications
  router.get(
    "/workspaces/:workspaceId/notifications",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMembership(request, response);
        if (!ctx) return;

        const parsed = notificationListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid query parameters.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const { page, limit } = parsed.data;
        const skip = (page - 1) * limit;
        const filter = {
          workspaceId: ctx.workspaceId,
          userId: ctx.user._id,
        };

        const [items, total, unreadCount] = await Promise.all([
          notifications
            .find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray(),
          notifications.countDocuments(filter),
          notifications.countDocuments({ ...filter, readAt: null }),
        ]);

        response.status(200).json({
          success: true,
          data: {
            items: items.map(toNotificationDto),
            unreadCount,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/notifications/:notificationId/read
  router.post(
    "/workspaces/:workspaceId/notifications/:notificationId/read",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMembership(request, response);
        if (!ctx) return;

        const notificationId = parseObjectId(request.params.notificationId);
        if (!notificationId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const updated = await notifications.findOneAndUpdate(
          {
            _id: notificationId,
            workspaceId: ctx.workspaceId,
            userId: ctx.user._id,
          },
          { $set: { readAt: new Date() } },
          { returnDocument: "after" },
        );

        if (!updated) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        response.status(200).json({
          success: true,
          data: { notification: toNotificationDto(updated) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/notifications/read-all
  router.post(
    "/workspaces/:workspaceId/notifications/read-all",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMembership(request, response);
        if (!ctx) return;

        await notifications.updateMany(
          {
            workspaceId: ctx.workspaceId,
            userId: ctx.user._id,
            readAt: null,
          },
          { $set: { readAt: new Date() } },
        );

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
