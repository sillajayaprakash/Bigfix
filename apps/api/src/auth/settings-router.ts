import {
  changeEmailSchema,
  changePasswordSchema,
  confirmEmailChangeSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from "@bugtrack/contracts";
import argon2 from "argon2";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { createSmtpTransport, isLoopbackSmtpHost } from "./smtp.js";
import { Router, type Response } from "express";
import {
  type InvitationDocument,
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type NotificationDocument,
  type SessionDocument,
  type UserDocument,
  type VerificationEmailOutboxDocument,
  type WorkspaceDocument,
} from "./collections.js";
import { createOpaqueToken, encryptSecret, hashToken } from "./crypto.js";
import {
  clearSessionCookie,
  createAuthenticate,
  getAuthContext,
  requireCsrf,
  SESSION_COOKIE,
} from "./middleware.js";
import type { RealtimeHub } from "../realtime/socket.js";

const EMAIL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;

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

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface SettingsRouterOptions {
  webOrigin: string;
  encryptionKey?: Buffer;
  realtime?: RealtimeHub;
  rateLimitMax?: number;
  smtp?: {
    host: string;
    port: number;
    secure: boolean;
    from: string;
  };
}

export function createSettingsRouter(
  db: Db,
  options: SettingsRouterOptions,
): Router {
  const router = Router();
  const authenticate = createAuthenticate(db);
  const csrf = requireCsrf;

  const users = db.collection<UserDocument>("users");
  const sessions = db.collection<SessionDocument>("sessions");
  const memberships = db.collection<MembershipDocument>("memberships");
  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const issues = db.collection<IssueDocument>("issues");
  const activities = db.collection<IssueActivityDocument>("issue_activities");
  const invitations = db.collection<InvitationDocument>("invitations");
  const notifications = db.collection<NotificationDocument>("notifications");
  const outbox = db.collection<VerificationEmailOutboxDocument>(
    "outbox_events",
  );

  const settingsRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: options.rateLimitMax ?? 10,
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
        "Too many attempts. Please wait a minute and try again.",
      );
    },
  });

  async function sendNoticeEmail(
    toEmail: string,
    subject: string,
    text: string,
  ): Promise<boolean> {
    if (!options.smtp) return false;
    try {
      const transporter = createSmtpTransport({
        host: options.smtp.host,
        port: options.smtp.port,
        secure: options.smtp.secure,
        from: options.smtp.from,
        isLoopback: isLoopbackSmtpHost(options.smtp.host),
      });
      await transporter.sendMail({
        from: options.smtp.from,
        to: toEmail,
        subject,
        text,
      });
      return true;
    } catch (error) {
      const errObj = error as { code?: string; message?: string };
      console.error("Settings email send failed", {
        errorType: error instanceof Error ? error.name : "UnknownMailError",
        ...(errObj?.code ? { code: errObj.code } : {}),
        ...(errObj?.message
          ? { message: errObj.message.replace(/https?:\/\/\S+/gi, "[redacted-url]").slice(0, 200) }
          : {}),
      });
      return false;
    }
  }

  // PATCH /api/v1/auth/me
  router.patch(
    "/me",
    authenticate,
    csrf,
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHENTICATED", "Authentication required.");
          return;
        }
        const parsed = updateProfileSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid profile payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const now = new Date();
        await users.updateOne(
          { _id: auth.user._id },
          { $set: { name: parsed.data.name, updatedAt: now } },
        );

        response.status(200).json({
          success: true,
          data: {
            user: {
              id: auth.user._id.toHexString(),
              name: parsed.data.name,
              email: auth.user.email,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /api/v1/auth/change-password
  router.post(
    "/change-password",
    authenticate,
    csrf,
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHENTICATED", "Authentication required.");
          return;
        }
        const parsed = changePasswordSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid password change payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const validCurrent = await argon2.verify(
          auth.user.passwordHash,
          parsed.data.currentPassword,
        );
        if (!validCurrent) {
          sendError(
            response,
            401,
            "INVALID_CREDENTIALS",
            "Current password is incorrect.",
          );
          return;
        }

        if (parsed.data.newPassword === parsed.data.currentPassword) {
          sendError(
            response,
            400,
            "SAME_PASSWORD",
            "New password must be different from your current password.",
          );
          return;
        }

        const newHash = await argon2.hash(parsed.data.newPassword, {
          type: argon2.argon2id,
        });
        const now = new Date();
        await users.updateOne(
          { _id: auth.user._id },
          {
            $set: { passwordHash: newHash, updatedAt: now },
            $unset: {
              passwordResetTokenHash: "",
              passwordResetExpiresAt: "",
            },
          },
        );

        // Revoke all OTHER sessions and disconnect their sockets
        const otherSessions = await sessions
          .find({
            userId: auth.user._id,
            _id: { $ne: auth.session._id },
          })
          .toArray();
        await sessions.deleteMany({
          userId: auth.user._id,
          _id: { $ne: auth.session._id },
        });
        for (const s of otherSessions) {
          options.realtime?.disconnectSessionSockets(s._id.toHexString());
        }

        // Rotate current session token (ensure only one Set-Cookie header)
        const newRawToken = createOpaqueToken();
        await sessions.updateOne(
          { _id: auth.session._id },
          { $set: { tokenHash: hashToken(newRawToken), lastUsedAt: now } },
        );
        response.removeHeader("Set-Cookie");
        response.cookie(SESSION_COOKIE, newRawToken, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
        });

        const emailSent = await sendNoticeEmail(
          auth.user.email,
          "BugTrack: Your password was changed",
          "Your BugTrack password was just changed. If this was not you, please contact support immediately.",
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

  // POST /api/v1/auth/change-email
  router.post(
    "/change-email",
    authenticate,
    csrf,
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHENTICATED", "Authentication required.");
          return;
        }
        const parsed = changeEmailSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid email change payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const validCurrent = await argon2.verify(
          auth.user.passwordHash,
          parsed.data.currentPassword,
        );
        if (!validCurrent) {
          sendError(
            response,
            401,
            "INVALID_CREDENTIALS",
            "Current password is incorrect.",
          );
          return;
        }

        const newEmail = parsed.data.newEmail;
        const existingOther = await users.findOne({ email: newEmail });
        if (existingOther) {
          // Neutral response: do not reveal whether the email exists
          response.status(200).json({
            success: true,
            data: { emailSent: false },
          });
          return;
        }

        const rawToken = createOpaqueToken();
        const now = new Date();
        await users.updateOne(
          { _id: auth.user._id },
          {
            $set: {
              pendingEmail: newEmail,
              pendingEmailTokenHash: hashToken(rawToken),
              pendingEmailExpiresAt: new Date(
                now.getTime() + EMAIL_CHANGE_TTL_MS,
              ),
              updatedAt: now,
            },
          },
        );

        const confirmUrl = `${options.webOrigin}/?confirmEmailToken=${rawToken}`;
        const emailSent = await sendNoticeEmail(
          newEmail,
          "BugTrack: Confirm your new email address",
          `Confirm your new email address for BugTrack by opening:\n\n${confirmUrl}\n\nThis link expires in 24 hours.`,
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

  // POST /api/v1/auth/confirm-email-change (token-only)
  router.post(
    "/confirm-email-change",
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const parsed = confirmEmailChangeSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid confirmation token.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const now = new Date();
        const tokenHash = hashToken(parsed.data.token);
        const user = await users.findOne({
          pendingEmailTokenHash: tokenHash,
          isActive: true,
          pendingEmailExpiresAt: { $gt: now },
        });

        if (!user || !user.pendingEmail) {
          sendError(
            response,
            400,
            "INVALID_OR_EXPIRED_TOKEN",
            "Email change token is invalid or expired.",
          );
          return;
        }

        const oldEmail = user.email;
        const newEmail = user.pendingEmail;

        const duplicate = await users.findOne({
          email: newEmail,
          _id: { $ne: user._id },
        });
        if (duplicate) {
          sendError(
            response,
            409,
            "EMAIL_IN_USE",
            "That email address is already in use.",
          );
          return;
        }

        try {
          const updated = await users.findOneAndUpdate(
            {
              _id: user._id,
              isActive: true,
              pendingEmail: newEmail,
              pendingEmailTokenHash: tokenHash,
              pendingEmailExpiresAt: { $gt: now },
            },
            {
              $set: {
                email: newEmail,
                isEmailVerified: true,
                updatedAt: now,
              },
              $unset: {
                pendingEmail: "",
                pendingEmailTokenHash: "",
                pendingEmailExpiresAt: "",
                passwordResetTokenHash: "",
                passwordResetExpiresAt: "",
              },
            },
            { returnDocument: "after" },
          );

          if (!updated) {
            sendError(
              response,
              400,
              "INVALID_OR_EXPIRED_TOKEN",
              "Email change token is invalid or expired.",
            );
            return;
          }
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000) {
            sendError(
              response,
              409,
              "EMAIL_IN_USE",
              "That email address is already in use.",
            );
            return;
          }
          throw error;
        }

        await sessions.deleteMany({ userId: user._id });
        options.realtime?.disconnectUserSockets(user._id.toHexString());

        await sendNoticeEmail(
          oldEmail,
          "BugTrack: Your email address was changed",
          "The email address on your BugTrack account was just changed. If this was not you, please contact support immediately.",
        );

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /api/v1/auth/delete-account
  router.post(
    "/delete-account",
    authenticate,
    csrf,
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHENTICATED", "Authentication required.");
          return;
        }
        const parsed = deleteAccountSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid account deletion payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const validCurrent = await argon2.verify(
          auth.user.passwordHash,
          parsed.data.currentPassword,
        );
        if (!validCurrent) {
          sendError(
            response,
            401,
            "INVALID_CREDENTIALS",
            "Current password is incorrect.",
          );
          return;
        }

        const userId = auth.user._id;
        const now = new Date();
        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            const userMemberships = await memberships
              .find({ userId }, { session })
              .toArray();
            const workspaceIds = userMemberships.map((m) => m.workspaceId);

            if (workspaceIds.length > 0) {
              await workspaces.updateMany(
                { _id: { $in: workspaceIds } },
                { $inc: { adminChangeCounter: 1 } },
                { session },
              );

              for (const m of userMemberships) {
                if (m.role === "ADMIN") {
                  const adminCount = await memberships.countDocuments(
                    { workspaceId: m.workspaceId, role: "ADMIN" },
                    { session },
                  );
                  if (adminCount <= 1) {
                    throw new HttpError(
                      409,
                      "LAST_ADMIN_REQUIRED",
                      "Promote another admin in your workspaces before deleting your account.",
                    );
                  }
                }
              }

              await memberships.deleteMany({ userId }, { session });

              const assignedIssues = await issues
                .find(
                  { assigneeId: userId, archivedAt: null },
                  { session },
                )
                .toArray();
              if (assignedIssues.length > 0) {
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
                    workspaceId: issue.workspaceId,
                    projectId: issue.projectId,
                    issueId: issue._id,
                    actorId: userId,
                    action: "UPDATED" as const,
                    changes: [
                      {
                        field: "assigneeId",
                        oldValue: userId.toHexString(),
                        newValue: null,
                      },
                    ],
                    createdAt: now,
                  })),
                  { session },
                );
              }
            }

            await invitations.updateMany(
              { invitedBy: userId, status: "PENDING" },
              { $set: { status: "REVOKED", updatedAt: now } },
              { session },
            );
            await notifications.deleteMany({ userId }, { session });
            await sessions.deleteMany({ userId }, { session });

            await users.updateOne(
              { _id: userId },
              {
                $set: {
                  isActive: false,
                  name: "Deleted user",
                  email: `deleted-${userId.toHexString()}@deleted.invalid`,
                  passwordHash: createOpaqueToken(),
                  deletedAt: now,
                  updatedAt: now,
                },
                $unset: {
                  pendingEmail: "",
                  pendingEmailTokenHash: "",
                  pendingEmailExpiresAt: "",
                  passwordResetTokenHash: "",
                  passwordResetExpiresAt: "",
                },
              },
              { session },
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

        options.realtime?.disconnectUserSockets(userId.toHexString());
        clearSessionCookie(response);
        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /api/v1/auth/forgot-password
  router.post(
    "/forgot-password",
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const parsed = forgotPasswordSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid email payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const email = parsed.data.email;
        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        const user = await users.findOne({ email, isActive: true });

        const cooldownMs = 2 * 60 * 1000;
        const inCooldown =
          user?.passwordResetLastSentAt &&
          now.getTime() - user.passwordResetLastSentAt.getTime() < cooldownMs;
        const dailyCount =
          user?.passwordResetDailyDate === today
            ? (user.passwordResetDailyCount ?? 0)
            : 0;
        const overCap = dailyCount >= 5;

        if (!user || inCooldown || overCap) {
          // Equivalent DB operation to minimize timing difference
          await outbox.findOne({ _id: new ObjectId() });
        } else {
          const rawToken = createOpaqueToken();
          const tokenHash = hashToken(rawToken);
          await users.updateOne(
            { _id: user._id },
            {
              $set: {
                passwordResetTokenHash: tokenHash,
                passwordResetExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
                passwordResetLastSentAt: now,
                passwordResetDailyDate: today,
                passwordResetDailyCount: dailyCount + 1,
                updatedAt: now,
              },
            },
          );

          if (options.encryptionKey) {
            await outbox.insertOne({
              _id: new ObjectId(),
              type: "password_reset",
              recipient: email,
              name: user.name,
              payload: {
                token: encryptSecret(rawToken, options.encryptionKey),
              },
              status: "pending",
              attempts: 0,
              availableAt: now,
              createdAt: now,
            });
          }
        }

        response.status(200).json({
          success: true,
          message: "If an account exists, a reset link was sent.",
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /api/v1/auth/reset-password
  router.post(
    "/reset-password",
    settingsRateLimiter,
    async (request, response, next) => {
      try {
        const parsed = resetPasswordSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid reset password payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const now = new Date();
        const tokenHash = hashToken(parsed.data.token);
        const user = await users.findOne({
          passwordResetTokenHash: tokenHash,
          isActive: true,
          passwordResetExpiresAt: { $gt: now },
        });
        if (!user) {
          sendError(
            response,
            400,
            "INVALID_OR_EXPIRED_TOKEN",
            "Reset token is invalid or expired.",
          );
          return;
        }

        const sameAsOld = await argon2.verify(
          user.passwordHash,
          parsed.data.newPassword,
        );
        if (sameAsOld) {
          sendError(
            response,
            400,
            "SAME_PASSWORD",
            "New password must be different from your current password.",
          );
          return;
        }

        const newHash = await argon2.hash(parsed.data.newPassword, {
          type: argon2.argon2id,
        });
        const updated = await users.findOneAndUpdate(
          {
            _id: user._id,
            isActive: true,
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: { $gt: now },
          },
          {
            $set: {
              passwordHash: newHash,
              isEmailVerified: true,
              updatedAt: now,
            },
            $unset: {
              passwordResetTokenHash: "",
              passwordResetExpiresAt: "",
            },
          },
          { returnDocument: "after" },
        );

        if (!updated) {
          sendError(
            response,
            400,
            "INVALID_OR_EXPIRED_TOKEN",
            "Reset token is invalid or expired.",
          );
          return;
        }

        await sessions.deleteMany({ userId: user._id });
        options.realtime?.disconnectUserSockets(user._id.toHexString());

        await sendNoticeEmail(
          user.email,
          "BugTrack: Your password was reset",
          "Your BugTrack password was just reset. If this was not you, please contact support immediately.",
        );

        response.status(200).json({ success: true });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
