import { type Db, type ObjectId } from "mongodb";
import type { EncryptedSecret } from "./crypto.js";

export interface UserDocument {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  isEmailVerified: boolean;
  isActive: boolean;
  pendingEmail?: string;
  pendingEmailTokenHash?: string;
  pendingEmailExpiresAt?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  passwordResetLastSentAt?: Date;
  passwordResetDailyCount?: number;
  passwordResetDailyDate?: string;
  deletedAt?: Date;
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
  type: "verification_email" | "password_reset";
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
  attachmentBytesUsed?: number;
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
  nextIssueNumber?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IssueDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  projectId: ObjectId;
  issueKey: string;
  title: string;
  description: string;
  type: "BUG" | "TASK" | "FEATURE";
  category:
    | "AUTHENTICATION"
    | "WORKSPACES_MEMBERSHIPS"
    | "PROJECTS"
    | "ISSUES_WORKFLOWS"
    | "COLLABORATION"
    | "ATTACHMENTS"
    | "DASHBOARD_ANALYTICS"
    | "OTHER";
  categoryRevision: number;
  status: "OPEN" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  severity: "TRIVIAL" | "MINOR" | "MAJOR" | "CRITICAL" | "BLOCKER";
  labels: string[];
  reporterId: ObjectId;
  assigneeId: ObjectId | null;
  version: number;
  fixedInReleaseId?: ObjectId | null;
  attachmentCount?: number;
  attachmentBytesUsed?: number;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReleaseDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  version: string;
  name: string;
  notes: string;
  status: "DRAFT" | "RELEASED";
  releaseDate: Date | null;
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  discardedAt: Date | null;
  lockVersion: number;
}

export interface InvitationDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  email: string;
  normalizedEmail: string;
  role: "PROJECT_MANAGER" | "DEVELOPER" | "VIEWER";
  invitedBy: ObjectId;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED";
  expiresAt: Date;
  acceptedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommentDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  projectId: ObjectId;
  issueId: ObjectId;
  authorId: ObjectId;
  content: string;
  mentionedUserIds: ObjectId[];
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  userId: ObjectId;
  issueId: ObjectId;
  commentId: ObjectId;
  type: "COMMENT" | "MENTION";
  title: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}

export interface AttachmentDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  projectId: ObjectId;
  issueId: ObjectId;
  uploadedBy: ObjectId;
  originalName: string;
  storageName: string;
  mimeType: string;
  fileSize: number;
  scanStatus: "DEFERRED";
  createdAt: Date;
}

export interface IssueActivityDocument {
  _id: ObjectId;
  workspaceId: ObjectId;
  projectId: ObjectId;
  issueId: ObjectId;
  actorId: ObjectId;
  action: "CREATED" | "UPDATED" | "ARCHIVED";
  changes: Array<{
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }>;
  createdAt: Date;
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

export async function ensureIssueIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<IssueDocument>("issues").createIndex(
      { projectId: 1, issueKey: 1 },
      { unique: true, name: "issues_project_key_unique" },
    ),
    db.collection<IssueDocument>("issues").createIndex(
      { workspaceId: 1, projectId: 1, updatedAt: -1, _id: 1 },
      { name: "issues_workspace_project_updated" },
    ),
    db.collection<IssueDocument>("issues").createIndex(
      { projectId: 1, status: 1, priority: 1 },
      { name: "issues_project_status_priority" },
    ),
    db.collection<IssueDocument>("issues").createIndex(
      { projectId: 1, assigneeId: 1, status: 1 },
      { name: "issues_project_assignee_status" },
    ),
    db.collection<IssueActivityDocument>("issue_activities").createIndex(
      { issueId: 1, createdAt: -1 },
      { name: "issue_activities_issue_created" },
    ),
  ]);
}

export async function ensureInvitationIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<InvitationDocument>("invitations").createIndex(
      { workspaceId: 1, normalizedEmail: 1, status: 1 },
      { name: "invitations_workspace_email_status" },
    ),
    db.collection<InvitationDocument>("invitations").createIndex(
      { normalizedEmail: 1, status: 1, expiresAt: 1 },
      { name: "invitations_email_status_expires" },
    ),
  ]);
}

export async function ensureCollaborationIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<CommentDocument>("comments").createIndex(
      { issueId: 1, createdAt: 1 },
      { name: "comments_issue_created" },
    ),
    db.collection<NotificationDocument>("notifications").createIndex(
      { userId: 1, workspaceId: 1, readAt: 1, createdAt: -1 },
      { name: "notifications_user_workspace_read_created" },
    ),
  ]);
  await db.collection("issues").createIndex(
    { title: "text", description: "text" },
    {
      name: "issues_text_title_description",
      weights: { title: 10, description: 3 },
      default_language: "english",
    },
  );
}

export async function ensureAttachmentIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<AttachmentDocument>("attachments").createIndex(
      { issueId: 1, createdAt: 1 },
      { name: "attachments_issue_created" },
    ),
    db.collection<AttachmentDocument>("attachments").createIndex(
      { storageName: 1 },
      { unique: true, name: "attachments_storage_name_unique" },
    ),
  ]);
}
