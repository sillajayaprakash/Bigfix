import { type Db, type ObjectId } from "mongodb";
import type { EncryptedSecret } from "./crypto.js";

export interface UserDocument {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  isEmailVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface VerificationTokenDocument {
  _id: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface SessionDocument {
  _id: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  csrfToken: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  lastUsedAt: Date;
  createdAt: Date;
}

export interface VerificationEmailOutboxDocument {
  _id: ObjectId;
  type: "verification_email";
  recipient?: string;
  name?: string;
  payload?: {
    token: EncryptedSecret;
  };
  status: "pending" | "processing" | "sent" | "failed" | "expired";
  attempts: number;
  availableAt: Date;
  leaseId?: string;
  leaseExpiresAt?: Date;
  lastErrorType?: string;
  createdAt: Date;
  sentAt?: Date;
}

export type WorkspaceRole =
  | "ADMIN"
  | "PROJECT_MANAGER"
  | "DEVELOPER"
  | "QA"
  | "VIEWER";

export interface WorkspaceDocument {
  _id: ObjectId;
  name: string;
  slug: string;
  ownerId: ObjectId;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MembershipDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  userId: ObjectId;
  role: WorkspaceRole;
  joinedAt: Date;
}

export interface ProjectDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  name: string;
  key: string;
  normalizedKey: string;
  description?: string;
  createdBy: ObjectId;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: Date;
  updatedAt: Date;
}

export async function ensureAuthIndexes(db: Db): Promise<void> {
  await Promise.all([
    db
      .collection<UserDocument>("users")
      .createIndex({ email: 1 }, { unique: true, name: "users_email_unique" }),
    db
      .collection<SessionDocument>("sessions")
      .createIndex(
        { tokenHash: 1 },
        { unique: true, name: "sessions_token_hash_unique" },
      ),
    db
      .collection<SessionDocument>("sessions")
      .createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "sessions_expires_ttl" },
      ),
    db
      .collection<SessionDocument>("sessions")
      .createIndex(
        { absoluteExpiresAt: 1 },
        { expireAfterSeconds: 0, name: "sessions_absolute_expires_ttl" },
      ),
    db
      .collection<VerificationTokenDocument>("verification_tokens")
      .createIndex(
        { tokenHash: 1 },
        { unique: true, name: "verification_token_hash_unique" },
      ),
    db
      .collection<VerificationTokenDocument>("verification_tokens")
      .createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "verification_tokens_expires_ttl" },
      ),
    db
      .collection<VerificationEmailOutboxDocument>("outbox_events")
      .createIndex(
        { type: 1, status: 1, availableAt: 1, createdAt: 1 },
        { name: "outbox_dispatch_pending" },
      ),
    db
      .collection<VerificationEmailOutboxDocument>("outbox_events")
      .createIndex(
        { type: 1, status: 1, leaseExpiresAt: 1 },
        { name: "outbox_dispatch_expired_lease" },
      ),
  ]);
}

export async function ensureWorkspaceProjectIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<WorkspaceDocument>("workspaces").createIndex(
      { slug: 1 },
      { unique: true, name: "workspaces_slug_unique" },
    ),
    db.collection<MembershipDocument>("memberships").createIndex(
      { workspaceId: 1, userId: 1 },
      { unique: true, name: "memberships_workspace_user_unique" },
    ),
    db.collection<MembershipDocument>("memberships").createIndex(
      { userId: 1, joinedAt: -1 },
      { name: "memberships_user_joined" },
    ),
    db.collection<ProjectDocument>("projects").createIndex(
      { workspaceId: 1, normalizedKey: 1 },
      { unique: true, name: "projects_workspace_key_unique" },
    ),
    db.collection<ProjectDocument>("projects").createIndex(
      { workspaceId: 1, updatedAt: -1, _id: 1 },
      { name: "projects_workspace_updated" },
    ),
  ]);
}
