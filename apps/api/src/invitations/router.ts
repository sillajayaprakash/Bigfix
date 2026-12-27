import {
  createInvitationSchema,
  updateMemberRoleSchema,
} from "@bugtrack/contracts";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ObjectId, type Db } from "mongodb";
import { createSmtpTransport, isLoopbackSmtpHost } from "../auth/smtp.js";
import { Router, type Request, type Response } from "express";
import {
  type InvitationDocument,
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type UserDocument,
  type WorkspaceDocument,
} from "../auth/collections.js";
import {
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";

import type { RealtimeHub } from "../realtime/socket.js";

const MAX_PENDING_INVITES_PER_WORKSPACE = 50;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, 100);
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

export interface InvitationRouterOptions {
  webOrigin: string;
  realtime?: RealtimeHub;
  smtp?: {
    host: string;
    port: number;
    secure: boolean;
    from: string;
  };
}

export function createInvitationRouter(
  db: Db,
  options: InvitationRouterOptions,
): Router {
  const router = Router();
  const authenticate = createAuthenticate(db);
  const csrf = requireCsrf;

  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const memberships = db.collection<MembershipDocument>("memberships");
  const users = db.collection<UserDocument>("users");
  const invitations = db.collection<InvitationDocument>("invitations");
  const issues = db.collection<IssueDocument>("issues");
  const activities = db.collection<IssueActivityDocument>("issue_activities");

  const inviteRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (request, response) => {
      const auth = getAuthContext(response);
      const email =
        typeof request.body?.email === "string"
          ? request.body.email.trim().toLowerCase()
          : "";
      return `${auth?.user._id.toHexString() ?? ipKeyGenerator(request.ip ?? "127.0.0.1")}:${email}`;
    },
    handler: (_request, response) => {
      sendError(
        response,
        429,
        "RATE_LIMITED",
        "Too many invitations sent. Please wait a minute and try again.",
      );
    },
  });

  async function requireWorkspaceMember(
    request: Request,
    response: Response,
  ): Promise<{
    user: UserDocument;
    workspace: WorkspaceDocument;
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
    const [workspace, membership] = await Promise.all([
      workspaces.findOne({ _id: workspaceId }),
      memberships.findOne({ workspaceId, userId: auth.user._id }),
    ]);
    if (!workspace || !membership) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }
    return { user: auth.user, workspace, membership };
  }

  async function sendInvitationEmail(
    workspaceName: string,
    toEmail: string,
    role: string,
    expiresAt: Date,
  ): Promise<boolean> {
    if (!options.smtp) {
      return false;
    }
    try {
      const transporter = createSmtpTransport({
        host: options.smtp.host,
        port: options.smtp.port,
        secure: options.smtp.secure,
        from: options.smtp.from,
        isLoopback: isLoopbackSmtpHost(options.smtp.host),
      });
      const safeWorkspaceName = sanitizeHeaderText(workspaceName);
      await transporter.sendMail({
        from: options.smtp.from,
        to: toEmail,
        subject: `BugTrack: You are invited to ${safeWorkspaceName}`,
        text: [
          `You have been invited to join the workspace "${safeWorkspaceName}" as ${role}.`,
          `Sign in or register with this email at ${options.webOrigin} and open your Inbox to accept or decline.`,
          `This invitation expires on ${expiresAt.toISOString()}.`,
        ].join("\n\n"),
      });
      return true;
    } catch (error) {
      const errObj = error as { code?: string; message?: string };
      console.error("Invitation email send failed", {
        errorType: error instanceof Error ? error.name : "UnknownMailError",
        ...(errObj?.code ? { code: errObj.code } : {}),
        ...(errObj?.message
          ? { message: errObj.message.replace(/https?:\/\/\S+/gi, "[redacted-url]").slice(0, 200) }
          : {}),
      });
      return false;
    }
  }

  // POST /workspaces/:workspaceId/invitations
  router.post(
    "/workspaces/:workspaceId/invitations",
    authenticate,
    csrf,
    inviteRateLimiter,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        if (ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can invite members.",
          );
          return;
        }

        const parsed = createInvitationSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid invitation payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const normalizedEmail = parsed.data.email;
        const existingUser = await users.findOne({ email: normalizedEmail });
        if (existingUser) {
          const existingMember = await memberships.findOne({
            workspaceId: ctx.workspace._id,
            userId: existingUser._id,
          });
          if (existingMember) {
            sendError(
              response,
              409,
              "ALREADY_A_MEMBER",
              "This user is already a member of the workspace.",
            );
            return;
          }
        }

        const now = new Date();
        const pendingCount = await invitations.countDocuments({
          workspaceId: ctx.workspace._id,
          status: "PENDING",
          expiresAt: { $gt: now },
        });
        if (pendingCount >= MAX_PENDING_INVITES_PER_WORKSPACE) {
          sendError(
            response,
            409,
            "INVITE_LIMIT_REACHED",
            "Maximum pending invitations reached for this workspace.",
          );
          return;
        }

        await invitations.updateMany(
          {
            workspaceId: ctx.workspace._id,
            normalizedEmail,
            status: "PENDING",
          },
          { $set: { status: "REVOKED", updatedAt: now } },
        );

        const inviteDoc: InvitationDocument = {
          _id: new ObjectId(),
          workspaceId: ctx.workspace._id,
          email: normalizedEmail,
          normalizedEmail,
          role: parsed.data.role,
          invitedBy: ctx.user._id,
          status: "PENDING",
          expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
          createdAt: now,
          updatedAt: now,
        };
        await invitations.insertOne(inviteDoc);

        const emailSent = await sendInvitationEmail(
          ctx.workspace.name,
          normalizedEmail,
          parsed.data.role,
          inviteDoc.expiresAt,
        );

        response.status(201).json({
          success: true,
          data: {
            invitation: {
              id: inviteDoc._id.toHexString(),
              workspaceId: inviteDoc.workspaceId.toHexString(),
              email: inviteDoc.email,
              role: inviteDoc.role,
              status: inviteDoc.status,
              expiresAt: inviteDoc.expiresAt.toISOString(),
              createdAt: inviteDoc.createdAt.toISOString(),
            },
            emailSent,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/invitations
  router.get(
    "/workspaces/:workspaceId/invitations",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        if (ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can view pending invitations.",
          );
          return;
        }

        const now = new Date();
        const items = await invitations
          .find({
            workspaceId: ctx.workspace._id,
            status: "PENDING",
            expiresAt: { $gt: now },
          })
          .sort({ createdAt: -1 })
          .toArray();

        response.status(200).json({
          success: true,
          data: {
            items: items.map((inv) => ({
              id: inv._id.toHexString(),
              workspaceId: inv.workspaceId.toHexString(),
              email: inv.email,
              role: inv.role,
              status: inv.status,
              expiresAt: inv.expiresAt.toISOString(),
              createdAt: inv.createdAt.toISOString(),
            })),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/invitations/:invitationId/revoke
  router.post(
    "/workspaces/:workspaceId/invitations/:invitationId/revoke",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        if (ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can revoke invitations.",
          );
          return;
        }

        const invitationId = parseObjectId(request.params.invitationId);
        if (!invitationId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const updated = await invitations.findOneAndUpdate(
          {
            _id: invitationId,
            workspaceId: ctx.workspace._id,
            status: "PENDING",
          },
          { $set: { status: "REVOKED", updatedAt: new Date() } },
          { returnDocument: "after" },
        );

        if (!updated) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        response.status(200).json({
          success: true,
          data: {
            invitation: {
              id: updated._id.toHexString(),
              status: updated.status,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/invitations/:invitationId/resend
  router.post(
    "/workspaces/:workspaceId/invitations/:invitationId/resend",
    authenticate,
    csrf,
    inviteRateLimiter,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        if (ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can resend invitations.",
          );
          return;
        }

        const invitationId = parseObjectId(request.params.invitationId);
        if (!invitationId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const invite = await invitations.findOne({
          _id: invitationId,
          workspaceId: ctx.workspace._id,
          status: "PENDING",
          expiresAt: { $gt: new Date() },
        });
        if (!invite) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const emailSent = await sendInvitationEmail(
          ctx.workspace.name,
          invite.email,
          invite.role,
          invite.expiresAt,
        );

        response.status(200).json({
          success: true,
          data: { emailSent },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /invitations/inbox
  router.get(
    "/invitations/inbox",
    authenticate,
    async (_request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        if (!auth.user.isEmailVerified) {
          response.status(200).json({ success: true, data: { items: [] } });
          return;
        }

        const now = new Date();
        const pending = await invitations
          .find({
            normalizedEmail: auth.user.email,
            status: "PENDING",
            expiresAt: { $gt: now },
          })
          .sort({ createdAt: -1 })
          .toArray();

        const workspaceIds = pending.map((i) => i.workspaceId);
        const wsDocs = await workspaces
          .find({ _id: { $in: workspaceIds } })
          .toArray();
        const wsMap = new Map(wsDocs.map((w) => [w._id.toHexString(), w.name]));

        response.status(200).json({
          success: true,
          data: {
            items: pending.map((inv) => ({
              id: inv._id.toHexString(),
              workspaceId: inv.workspaceId.toHexString(),
              workspaceName:
                wsMap.get(inv.workspaceId.toHexString()) ?? "Workspace",
              role: inv.role,
              expiresAt: inv.expiresAt.toISOString(),
              createdAt: inv.createdAt.toISOString(),
            })),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /invitations/:invitationId/accept
  router.post(
    "/invitations/:invitationId/accept",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        if (!auth.user.isEmailVerified) {
          sendError(
            response,
            403,
            "EMAIL_NOT_VERIFIED",
            "Verify your email before accepting invitations.",
          );
          return;
        }

        const invitationId = parseObjectId(request.params.invitationId);
        if (!invitationId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const session = db.client.startSession();
        let acceptedMembership = null as MembershipDocument | null;
        try {
          await session.withTransaction(async () => {
            const invite = await invitations.findOne(
              { _id: invitationId },
              { session },
            );
            if (!invite || invite.normalizedEmail !== auth.user.email) {
              throw new HttpError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
            }
            if (invite.status !== "PENDING") {
              throw new HttpError(
                409,
                "INVITATION_ALREADY_USED",
                "This invitation is no longer pending.",
              );
            }
            const now = new Date();
            if (invite.expiresAt <= now) {
              throw new HttpError(
                410,
                "INVITATION_EXPIRED",
                "This invitation has expired.",
              );
            }

            const marked = await invitations.findOneAndUpdate(
              { _id: invite._id, status: "PENDING" },
              {
                $set: {
                  status: "ACCEPTED",
                  acceptedAt: now,
                  updatedAt: now,
                },
              },
              { returnDocument: "after", session },
            );
            if (!marked) {
              throw new HttpError(
                409,
                "INVITATION_ALREADY_USED",
                "This invitation is no longer pending.",
              );
            }

            const existingMember = await memberships.findOne(
              { workspaceId: invite.workspaceId, userId: auth.user._id },
              { session },
            );
            if (existingMember) {
              acceptedMembership = existingMember;
              return;
            }

            const membershipDoc: MembershipDocument = {
              _id: new ObjectId(),
              workspaceId: invite.workspaceId,
              userId: auth.user._id,
              role: invite.role,
              joinedAt: now,
            };
            await memberships.insertOne(membershipDoc, { session });
            acceptedMembership = membershipDoc;
          });
        } catch (error) {
          if (error instanceof HttpError) {
            sendError(response, error.status, error.code, error.message);
            return;
          }
          throw error;
        } finally {
          await session.endSession();
        }

        response.status(200).json({
          success: true,
          data: {
            membership: acceptedMembership
              ? {
                  id: acceptedMembership._id.toHexString(),
                  workspaceId: acceptedMembership.workspaceId.toHexString(),
                  role: acceptedMembership.role,
                }
              : null,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /invitations/:invitationId/decline
  router.post(
    "/invitations/:invitationId/decline",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        if (!auth.user.isEmailVerified) {
          sendError(
            response,
            403,
            "EMAIL_NOT_VERIFIED",
            "Verify your email before declining invitations.",
          );
          return;
        }

        const invitationId = parseObjectId(request.params.invitationId);
        if (!invitationId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const invite = await invitations.findOne({ _id: invitationId });
        if (!invite || invite.normalizedEmail !== auth.user.email) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        if (invite.status !== "PENDING") {
          sendError(
            response,
            409,
            "INVITATION_ALREADY_USED",
            "This invitation is no longer pending.",
          );
          return;
        }

        await invitations.updateOne(
          { _id: invite._id, status: "PENDING" },
          { $set: { status: "DECLINED", updatedAt: new Date() } },
        );

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/members
  router.get(
    "/workspaces/:workspaceId/members",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        const memberDocs = await memberships
          .find({ workspaceId: ctx.workspace._id })
          .sort({ joinedAt: 1 })
          .toArray();

        const userIds = memberDocs.map((m) => m.userId);
        const userDocs = await users
          .find({ _id: { $in: userIds } })
          .toArray();
        const userMap = new Map(userDocs.map((u) => [u._id.toHexString(), u]));

        response.status(200).json({
          success: true,
          data: {
            items: memberDocs.map((m) => {
              const u = userMap.get(m.userId.toHexString());
              return {
                id: m._id.toHexString(),
                userId: m.userId.toHexString(),
                name: u?.name ?? "Unknown",
                email: u?.email ?? "",
                role: m.role,
                joinedAt: m.joinedAt.toISOString(),
              };
            }),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // PATCH /workspaces/:workspaceId/members/:memberId
  router.patch(
    "/workspaces/:workspaceId/members/:memberId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        if (ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can change member roles.",
          );
          return;
        }

        const memberId = parseObjectId(request.params.memberId);
        if (!memberId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const parsed = updateMemberRoleSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid role payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const session = db.client.startSession();
        let updatedMember = null as MembershipDocument | null;
        try {
          await session.withTransaction(async () => {
            const target = await memberships.findOne(
              { _id: memberId, workspaceId: ctx.workspace._id },
              { session },
            );
            if (!target) {
              throw new HttpError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
            }

            if (target.role === "ADMIN" && parsed.data.role !== "ADMIN") {
              await workspaces.updateOne(
                { _id: ctx.workspace._id },
                { $inc: { adminChangeCounter: 1 } },
                { session },
              );
              const adminCount = await memberships.countDocuments(
                { workspaceId: ctx.workspace._id, role: "ADMIN" },
                { session },
              );
              if (adminCount <= 1) {
                throw new HttpError(
                  409,
                  "LAST_ADMIN_REQUIRED",
                  "A workspace must keep at least one ADMIN.",
                );
              }
            }

            updatedMember = await memberships.findOneAndUpdate(
              { _id: target._id, workspaceId: ctx.workspace._id },
              { $set: { role: parsed.data.role } },
              { returnDocument: "after", session },
            );
          });
        } catch (error) {
          if (error instanceof HttpError) {
            sendError(response, error.status, error.code, error.message);
            return;
          }
          throw error;
        } finally {
          await session.endSession();
        }

        response.status(200).json({
          success: true,
          data: {
            member: updatedMember
              ? {
                  id: updatedMember._id.toHexString(),
                  userId: updatedMember.userId.toHexString(),
                  role: updatedMember.role,
                }
              : null,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // DELETE /workspaces/:workspaceId/members/:memberId
  router.delete(
    "/workspaces/:workspaceId/members/:memberId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireWorkspaceMember(request, response);
        if (!ctx) return;

        const memberId = parseObjectId(request.params.memberId);
        if (!memberId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const isSelf = memberId.equals(ctx.membership._id);
        if (!isSelf && ctx.membership.role !== "ADMIN") {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "Only workspace admins can remove other members.",
          );
          return;
        }

        const session = db.client.startSession();
        let removedUserId: string | null = null;
        try {
          await session.withTransaction(async () => {
            const target = await memberships.findOne(
              { _id: memberId, workspaceId: ctx.workspace._id },
              { session },
            );
            if (!target) {
              throw new HttpError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
            }

            if (target.role === "ADMIN") {
              await workspaces.updateOne(
                { _id: ctx.workspace._id },
                { $inc: { adminChangeCounter: 1 } },
                { session },
              );
              const adminCount = await memberships.countDocuments(
                { workspaceId: ctx.workspace._id, role: "ADMIN" },
                { session },
              );
              if (adminCount <= 1) {
                throw new HttpError(
                  409,
                  "LAST_ADMIN_REQUIRED",
                  "A workspace must keep at least one ADMIN.",
                );
              }
            }

            await memberships.deleteOne(
              { _id: target._id, workspaceId: ctx.workspace._id },
              { session },
            );
            removedUserId = target.userId.toHexString();

            const assignedIssues = await issues
              .find(
                {
                  workspaceId: ctx.workspace._id,
                  assigneeId: target.userId,
                  archivedAt: null,
                },
                { session },
              )
              .toArray();

            if (assignedIssues.length > 0) {
              const now = new Date();
              await issues.updateMany(
                {
                  _id: { $in: assignedIssues.map((i) => i._id) },
                  archivedAt: null,
                },
                {
                  $set: { assigneeId: null, updatedAt: now },
                  $inc: { version: 1 },
                },
                { session },
              );

              await activities.insertMany(
                assignedIssues.map((issue) => ({
                  _id: new ObjectId(),
                  workspaceId: ctx.workspace._id,
                  projectId: issue.projectId,
                  issueId: issue._id,
                  actorId: ctx.user._id,
                  action: "UPDATED" as const,
                  changes: [
                    {
                      field: "assigneeId",
                      oldValue: target.userId.toHexString(),
                      newValue: null,
                    },
                  ],
                  createdAt: now,
                })),
                { session },
              );
            }
          });
        } catch (error) {
          if (error instanceof HttpError) {
            sendError(response, error.status, error.code, error.message);
            return;
          }
          throw error;
        } finally {
          await session.endSession();
        }

        if (removedUserId && options.realtime) {
          options.realtime.disconnectUserSockets(removedUserId);
        }

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
