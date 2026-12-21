import argon2, { type HashOptions } from "argon2";
import { type Db, MongoServerError, ObjectId } from "mongodb";
import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import {
  loginSchema,
  registerSchema,
  verifyEmailSchema,
} from "@bugtrack/contracts";
import {
  constantTimeEqual,
  createOpaqueToken,
  encryptSecret,
  hashToken,
} from "./crypto.js";
import {
  type SessionDocument,
  type UserDocument,
  type VerificationEmailOutboxDocument,
  type VerificationTokenDocument,
} from "./collections.js";

const SESSION_COOKIE = "__Host-bugtrack.sid";
const SESSION_IDLE_MS = 30 * 60 * 1000;
const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFICATION_TOKEN_MS = 24 * 60 * 60 * 1000;
const ARGON2_OPTIONS: HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};

interface AuthContext {
  user: UserDocument;
  session: SessionDocument;
}

interface AuthLocals extends Record<string, unknown> {
  auth?: AuthContext;
}

interface AuthRouterOptions {
  encryptionKey: Buffer;
  webOrigin: string;
  emailDeliveryConfigured: boolean;
}

class InvalidVerificationTokenError extends Error {}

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

function getCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.cookie?.split(";") ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) {
      continue;
    }

    return cookie.slice(separator + 1).trim();
  }
  return undefined;
}

function setSessionCookie(response: Response, token: string, expiresAt: Date) {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
  });
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });
}

function validationDetails(issues: { path: PropertyKey[]; message: string }[]) {
  return issues.map((issue) => ({
    path: issue.path.map(String),
    message: issue.message,
  }));
}

function makeLimiter(limit: number, windowMs: number): RequestHandler {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      sendError(
        response,
        429,
        "RATE_LIMITED",
        "Too many authentication attempts. Try again later.",
      );
    },
  });
}

export function createAuthRouter(db: Db, options: AuthRouterOptions): Router {
  if (options.encryptionKey.length !== 32) {
    throw new Error("Auth token encryption key must be exactly 32 bytes.");
  }
  const expectedOrigin = new URL(options.webOrigin).origin;
  const router = Router();
  const users = db.collection<UserDocument>("users");
  const sessions = db.collection<SessionDocument>("sessions");
  const verificationTokens = db.collection<VerificationTokenDocument>(
    "verification_tokens",
  );
  const outbox =
    db.collection<VerificationEmailOutboxDocument>("outbox_events");

  const requireAllowedOrigin: RequestHandler = (request, response, next) => {
    if (request.get("origin") !== expectedOrigin) {
      sendError(
        response,
        403,
        "ORIGIN_NOT_ALLOWED",
        "This request origin is not allowed.",
      );
      return;
    }
    next();
  };

  const authenticate: RequestHandler<
    Record<string, never>,
    unknown,
    unknown,
    Record<string, never>,
    AuthLocals
  > = async (request, response, next) => {
    const token = getCookie(request, SESSION_COOKIE);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      clearSessionCookie(response);
      sendError(
        response,
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
      return;
    }

    const now = new Date();
    const session = await sessions.findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: now },
      absoluteExpiresAt: { $gt: now },
    });
    if (!session) {
      clearSessionCookie(response);
      sendError(
        response,
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
      return;
    }

    const user = await users.findOne({
      _id: session.userId,
      isActive: true,
    });
    if (!user) {
      await sessions.deleteOne({ _id: session._id });
      clearSessionCookie(response);
      sendError(
        response,
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
      return;
    }

    const expiresAt = new Date(
      Math.min(
        now.getTime() + SESSION_IDLE_MS,
        session.absoluteExpiresAt.getTime(),
      ),
    );
    const refreshed = await sessions.updateOne(
      {
        _id: session._id,
        expiresAt: { $gt: now },
        absoluteExpiresAt: { $gt: now },
      },
      { $set: { expiresAt, lastUsedAt: now } },
    );
    if (refreshed.matchedCount !== 1) {
      clearSessionCookie(response);
      sendError(
        response,
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
      return;
    }

    session.expiresAt = expiresAt;
    setSessionCookie(response, token, expiresAt);
    response.locals.auth = { user, session };
    next();
  };

  const requireCsrf: RequestHandler<
    Record<string, never>,
    unknown,
    unknown,
    Record<string, never>,
    AuthLocals
  > = (request, response, next) => {
    const auth = response.locals.auth;
    const providedToken = request.get("x-csrf-token");
    if (
      !auth ||
      !providedToken ||
      !constantTimeEqual(providedToken, auth.session.csrfToken)
    ) {
      sendError(
        response,
        403,
        "CSRF_VALIDATION_FAILED",
        "CSRF validation failed.",
      );
      return;
    }
    next();
  };

  router.use(requireAllowedOrigin);

  router.post(
    "/register",
    makeLimiter(5, 60 * 60 * 1000),
    async (request, response) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Registration input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }

      const registrationMessage = options.emailDeliveryConfigured
        ? "Registration accepted. If this address is eligible, verification instructions are queued; delivery is not confirmed yet."
        : "Registration accepted. If this address is eligible, local email delivery must be configured before verification can proceed.";
      const now = new Date();
      const rawToken = createOpaqueToken();
      const user: UserDocument = {
        _id: new ObjectId(),
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: await argon2.hash(parsed.data.password, ARGON2_OPTIONS),
        isEmailVerified: false,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      const verificationToken: VerificationTokenDocument = {
        _id: new ObjectId(),
        userId: user._id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(now.getTime() + VERIFICATION_TOKEN_MS),
        createdAt: now,
      };
      const outboxEvent: VerificationEmailOutboxDocument = {
        _id: new ObjectId(),
        type: "verification_email",
        recipient: user.email,
        name: user.name,
        payload: { token: encryptSecret(rawToken, options.encryptionKey) },
        status: "pending",
        attempts: 0,
        availableAt: now,
        createdAt: now,
      };

      const transaction = db.client.startSession();
      try {
        await transaction.withTransaction(async () => {
          await users.insertOne(user, { session: transaction });
          await verificationTokens.insertOne(verificationToken, {
            session: transaction,
          });
          await outbox.insertOne(outboxEvent, { session: transaction });
        });
      } catch (error) {
        if (
          error instanceof MongoServerError &&
          error.code === 11000 &&
          error.keyPattern?.email
        ) {
          response.status(201).json({
            success: true,
            message: registrationMessage,
            data: {
              emailDeliveryConfigured: options.emailDeliveryConfigured,
            },
          });
          return;
        }
        throw error;
      } finally {
        await transaction.endSession();
      }

      response.status(201).json({
        success: true,
        message: registrationMessage,
        data: {
          emailDeliveryConfigured: options.emailDeliveryConfigured,
        },
      });
    },
  );

  router.post(
    "/verify-email",
    makeLimiter(10, 15 * 60 * 1000),
    async (request, response) => {
      const parsed = verifyEmailSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Verification input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }

      const transaction = db.client.startSession();
      try {
        await transaction.withTransaction(async () => {
          const token = await verificationTokens.findOne(
            {
              tokenHash: hashToken(parsed.data.token),
              expiresAt: { $gt: new Date() },
            },
            { session: transaction },
          );
          if (!token) {
            throw new InvalidVerificationTokenError();
          }

          const updated = await users.updateOne(
            { _id: token.userId, isEmailVerified: false, isActive: true },
            { $set: { isEmailVerified: true, updatedAt: new Date() } },
            { session: transaction },
          );
          if (updated.matchedCount !== 1) {
            throw new InvalidVerificationTokenError();
          }
          await verificationTokens.deleteOne(
            { _id: token._id },
            { session: transaction },
          );
        });
      } catch (error) {
        if (error instanceof InvalidVerificationTokenError) {
          sendError(
            response,
            400,
            "INVALID_OR_EXPIRED_VERIFICATION_TOKEN",
            "This verification link is invalid or has expired.",
          );
          return;
        }
        throw error;
      } finally {
        await transaction.endSession();
      }

      response.status(200).json({
        success: true,
        message: "Email address verified.",
        data: { emailVerified: true },
      });
    },
  );

  router.post(
    "/login",
    makeLimiter(10, 15 * 60 * 1000),
    async (request, response) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Login input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }

      const user = await users.findOne({ email: parsed.data.email });
      const passwordMatches = user
        ? await argon2.verify(user.passwordHash, parsed.data.password)
        : await argon2
            .hash(parsed.data.password, ARGON2_OPTIONS)
            .then(() => false);
      if (
        !user ||
        !passwordMatches ||
        !user.isActive ||
        !user.isEmailVerified
      ) {
        sendError(
          response,
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect, or the account is not verified.",
        );
        return;
      }

      const rawToken = createOpaqueToken();
      const csrfToken = createOpaqueToken();
      const now = new Date();
      const absoluteExpiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_MS);
      const expiresAt = new Date(
        Math.min(now.getTime() + SESSION_IDLE_MS, absoluteExpiresAt.getTime()),
      );
      const sessionDocument: SessionDocument = {
        _id: new ObjectId(),
        userId: user._id,
        tokenHash: hashToken(rawToken),
        csrfToken,
        expiresAt,
        absoluteExpiresAt,
        lastUsedAt: now,
        createdAt: now,
      };

      const existingToken = getCookie(request, SESSION_COOKIE);
      const transaction = db.client.startSession();
      try {
        await transaction.withTransaction(async () => {
          if (existingToken && /^[A-Za-z0-9_-]{43}$/.test(existingToken)) {
            await sessions.deleteOne(
              { tokenHash: hashToken(existingToken) },
              { session: transaction },
            );
          }
          await sessions.insertOne(sessionDocument, { session: transaction });
        });
      } finally {
        await transaction.endSession();
      }

      setSessionCookie(response, rawToken, expiresAt);
      response.status(200).json({
        success: true,
        message: "Login successful.",
        data: {
          user: {
            id: user._id.toHexString(),
            name: user.name,
            email: user.email,
            isEmailVerified: user.isEmailVerified,
          },
          csrfToken,
        },
      });
    },
  );

  router.get("/me", authenticate, (_request, response) => {
    const auth = response.locals.auth;
    if (!auth) {
      sendError(
        response,
        401,
        "UNAUTHENTICATED",
        "Authentication is required.",
      );
      return;
    }

    response.status(200).json({
      success: true,
      message: "Current user.",
      data: {
        user: {
          id: auth.user._id.toHexString(),
          name: auth.user.name,
          email: auth.user.email,
          isEmailVerified: auth.user.isEmailVerified,
        },
        csrfToken: auth.session.csrfToken,
        expiresAt: auth.session.expiresAt.toISOString(),
        absoluteExpiresAt: auth.session.absoluteExpiresAt.toISOString(),
      },
    });
  });

  router.post(
    "/logout",
    authenticate,
    requireCsrf,
    async (_request, response) => {
      const auth = response.locals.auth;
      if (!auth) {
        sendError(
          response,
          401,
          "UNAUTHENTICATED",
          "Authentication is required.",
        );
        return;
      }

      await sessions.deleteOne({ _id: auth.session._id });
      clearSessionCookie(response);
      response.status(204).end();
    },
  );

  return router;
}
