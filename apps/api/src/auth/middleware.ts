import { type Db } from "mongodb";
import {
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { constantTimeEqual, hashToken } from "./crypto.js";
import {
  type SessionDocument,
  type UserDocument,
} from "./collections.js";

export const SESSION_COOKIE = "__Host-bugtrack.sid";
export const SESSION_IDLE_MS = 30 * 60 * 1000;

export interface AuthContext {
  user: UserDocument;
  session: SessionDocument;
}

export interface AuthLocals extends Record<string, unknown> {
  auth?: AuthContext;
}

export function getCookie(request: Request, name: string): string | undefined {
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

export function setSessionCookie(
  response: Response,
  token: string,
  expiresAt: Date,
): void {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
    expires: expiresAt,
    maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
  });
}

export function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });
}

export function createAllowedOrigin(expectedOrigin: string): RequestHandler {
  const origin = new URL(expectedOrigin).origin;
  const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

  return (request, response, next) => {
    const requestOrigin = request.get("origin");
    if (requestOrigin !== undefined) {
      if (requestOrigin !== origin) {
        response.status(403).json({
          success: false,
          message: "This request origin is not allowed.",
          error: { code: "ORIGIN_NOT_ALLOWED" },
        });
        return;
      }
      next();
      return;
    }

    const referer = request.get("referer");
    if (referer !== undefined) {
      try {
        if (new URL(referer).origin === origin) {
          next();
          return;
        }
      } catch {
        // Invalid Referer URL falls through to 403
      }
      response.status(403).json({
        success: false,
        message: "This request origin is not allowed.",
        error: { code: "ORIGIN_NOT_ALLOWED" },
      });
      return;
    }

    if (safeMethods.has(request.method.toUpperCase())) {
      next();
      return;
    }

    response.status(403).json({
      success: false,
      message: "This request origin is not allowed.",
      error: { code: "ORIGIN_NOT_ALLOWED" },
    });
  };
}

export function createAuthenticate(
  db: Db,
): RequestHandler<
  Record<string, never>,
  unknown,
  unknown,
  Record<string, never>,
  AuthLocals
> {
  const sessions = db.collection<SessionDocument>("sessions");
  const users = db.collection<UserDocument>("users");

  return async (request, response, next) => {
    const token = getCookie(request, SESSION_COOKIE);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      clearSessionCookie(response);
      response.status(401).json({
        success: false,
        message: "Authentication is required.",
        error: { code: "UNAUTHENTICATED" },
      });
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
      response.status(401).json({
        success: false,
        message: "Authentication is required.",
        error: { code: "UNAUTHENTICATED" },
      });
      return;
    }

    const user = await users.findOne({
      _id: session.userId,
      isActive: true,
    });
    if (!user) {
      await sessions.deleteOne({ _id: session._id });
      clearSessionCookie(response);
      response.status(401).json({
        success: false,
        message: "Authentication is required.",
        error: { code: "UNAUTHENTICATED" },
      });
      return;
    }

    const expiresAt = new Date(
      Math.min(now.getTime() + SESSION_IDLE_MS, session.absoluteExpiresAt.getTime()),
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
      response.status(401).json({
        success: false,
        message: "Authentication is required.",
        error: { code: "UNAUTHENTICATED" },
      });
      return;
    }

    session.expiresAt = expiresAt;
    setSessionCookie(response, token, expiresAt);
    response.locals.auth = { user, session };
    next();
  };
}

export const requireCsrf: RequestHandler<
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
    response.status(403).json({
      success: false,
      message: "CSRF validation failed.",
      error: { code: "CSRF_VALIDATION_FAILED" },
    });
    return;
  }
  next();
};

export function getAuthContext(response: Response): AuthContext | undefined {
  return response.locals.auth as AuthContext | undefined;
}
