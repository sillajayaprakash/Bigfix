import type { Server as HttpServer } from "node:http";
import { ObjectId, type Db } from "mongodb";
import { Server as SocketIOServer, type Socket } from "socket.io";
import {
  type IssueDocument,
  type MembershipDocument,
  type SessionDocument,
  type UserDocument,
} from "../auth/collections.js";
import { hashToken } from "../auth/crypto.js";
import { SESSION_COOKIE } from "../auth/middleware.js";

function parseCookieValue(
  cookieHeader: string | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

export interface RealtimeHub {
  io: SocketIOServer;
  emitToWorkspace: (workspaceId: string, event: string, payload: unknown) => void;
  emitToIssue: (issueId: string, event: string, payload: unknown) => void;
  emitToUser: (userId: string, event: string, payload: unknown) => void;
  disconnectUserSockets: (userId: string) => void;
  disconnectSessionSockets: (sessionId: string) => void;
  close: () => Promise<void>;
}

export function createRealtimeHub(
  httpServer: HttpServer,
  db: Db,
  webOrigin: string,
): RealtimeHub {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: webOrigin,
      credentials: true,
    },
    maxHttpBufferSize: 16 * 1024,
  });

  const sessions = db.collection<SessionDocument>("sessions");
  const users = db.collection<UserDocument>("users");
  const memberships = db.collection<MembershipDocument>("memberships");
  const issues = db.collection<IssueDocument>("issues");

  const socketsByUser = new Map<string, Set<Socket>>();
  const socketsBySession = new Map<string, Set<Socket>>();

  io.use(async (socket, next) => {
    try {
      const origin = socket.handshake.headers.origin;
      if (origin && origin !== webOrigin) {
        next(new Error("FORBIDDEN_ORIGIN"));
        return;
      }

      const rawToken = parseCookieValue(
        socket.handshake.headers.cookie,
        SESSION_COOKIE,
      );
      if (!rawToken) {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      const now = new Date();
      // Do NOT extend session idle timer on socket handshake
      const session = await sessions.findOne({
        tokenHash: hashToken(rawToken),
        expiresAt: { $gt: now },
        absoluteExpiresAt: { $gt: now },
      });
      if (!session) {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      const user = await users.findOne({
        _id: session.userId,
        isActive: true,
      });
      if (!user) {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      socket.data.userId = user._id.toHexString();
      socket.data.sessionId = session._id.toHexString();
      socket.data.sessionExpiresAtMs = Math.min(
        session.expiresAt.getTime(),
        session.absoluteExpiresAt.getTime(),
      );
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    const sessionId = socket.data.sessionId as string;
    const sessionExpiresAtMs = socket.data.sessionExpiresAtMs as number;
    void socket.join(`user:${userId}`);

    let userSockets = socketsByUser.get(userId);
    if (!userSockets) {
      userSockets = new Set();
      socketsByUser.set(userId, userSockets);
    }
    userSockets.add(socket);

    let sessionSockets = socketsBySession.get(sessionId);
    if (!sessionSockets) {
      sessionSockets = new Set();
      socketsBySession.set(sessionId, sessionSockets);
    }
    sessionSockets.add(socket);

    const msUntilExpiry = Math.max(0, sessionExpiresAtMs - Date.now());
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.min(msUntilExpiry, 2_147_483_647),
    );

    let eventCount = 0;
    let windowStart = Date.now();

    const checkRateLimit = () => {
      const now = Date.now();
      if (now - windowStart > 60_000) {
        windowStart = now;
        eventCount = 0;
      }
      eventCount += 1;
      return eventCount <= 60;
    };

    socket.on(
      "join",
      async (payload: unknown, ack?: (res: { ok: boolean }) => void) => {
        if (!checkRateLimit()) {
          ack?.({ ok: false });
          return;
        }
        if (!payload || typeof payload !== "object") {
          ack?.({ ok: false });
          return;
        }
        const { type, id } = payload as { type?: unknown; id?: unknown };
        if (!isValidObjectId(id)) {
          ack?.({ ok: false });
          return;
        }

        const now = new Date();
        const activeSession = await sessions.findOne({
          _id: new ObjectId(sessionId),
          expiresAt: { $gt: now },
          absoluteExpiresAt: { $gt: now },
        });
        if (!activeSession) {
          ack?.({ ok: false });
          socket.disconnect(true);
          return;
        }

        const userObjectId = new ObjectId(userId);
        if (type === "workspace") {
          const membership = await memberships.findOne({
            workspaceId: new ObjectId(id),
            userId: userObjectId,
          });
          if (membership) {
            await socket.join(`workspace:${id}`);
            ack?.({ ok: true });
            return;
          }
        } else if (type === "issue") {
          const issue = await issues.findOne({ _id: new ObjectId(id) });
          if (issue) {
            const membership = await memberships.findOne({
              workspaceId: issue.workspaceId,
              userId: userObjectId,
            });
            if (membership) {
              await socket.join(`issue:${id}`);
              ack?.({ ok: true });
              return;
            }
          }
        }
        ack?.({ ok: false });
      },
    );

    socket.on("leave", (payload: unknown) => {
      if (!checkRateLimit()) return;
      if (!payload || typeof payload !== "object") return;
      const { type, id } = payload as { type?: unknown; id?: unknown };
      if (!isValidObjectId(id)) return;
      if (type === "workspace") {
        void socket.leave(`workspace:${id}`);
      } else if (type === "issue") {
        void socket.leave(`issue:${id}`);
      }
    });

    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      const set = socketsByUser.get(userId);
      if (set) {
        set.delete(socket);
        if (set.size === 0) {
          socketsByUser.delete(userId);
        }
      }
      const sessSet = socketsBySession.get(sessionId);
      if (sessSet) {
        sessSet.delete(socket);
        if (sessSet.size === 0) {
          socketsBySession.delete(sessionId);
        }
      }
    });
  });

  return {
    io,
    emitToWorkspace(workspaceId, event, payload) {
      io.to(`workspace:${workspaceId}`).emit(event, payload);
    },
    emitToIssue(issueId, event, payload) {
      io.to(`issue:${issueId}`).emit(event, payload);
    },
    emitToUser(userId, event, payload) {
      io.to(`user:${userId}`).emit(event, payload);
    },
    disconnectUserSockets(userId) {
      const set = socketsByUser.get(userId);
      if (set) {
        for (const sock of set) {
          sock.disconnect(true);
        }
        socketsByUser.delete(userId);
      }
    },
    disconnectSessionSockets(sessionId) {
      const set = socketsBySession.get(sessionId);
      if (set) {
        for (const sock of set) {
          sock.disconnect(true);
        }
        socketsBySession.delete(sessionId);
      }
    },
    async close() {
      await io.close();
    },
  };
}
