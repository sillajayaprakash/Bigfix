import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: z.string().min(12).max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

const workspaceNameSchema = z.string().trim().min(1).max(100);
const workspaceDescriptionSchema = z.string().trim().max(1000);
const projectNameSchema = z.string().trim().min(1).max(100);
const projectDescriptionSchema = z.string().trim().max(1000);
const projectKeySchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,9}$/);

export const createWorkspaceSchema = z
  .object({
    name: workspaceNameSchema,
    description: workspaceDescriptionSchema.optional(),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    name: workspaceNameSchema.optional(),
    description: workspaceDescriptionSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const createProjectSchema = z
  .object({
    name: projectNameSchema,
    key: projectKeySchema,
    description: projectDescriptionSchema.optional(),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    name: projectNameSchema.optional(),
    description: projectDescriptionSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ISSUE_TYPES = ["BUG", "TASK", "FEATURE"] as const;
export const ISSUE_CATEGORIES = [
  "AUTHENTICATION",
  "WORKSPACES_MEMBERSHIPS",
  "PROJECTS",
  "ISSUES_WORKFLOWS",
  "COLLABORATION",
  "ATTACHMENTS",
  "DASHBOARD_ANALYTICS",
  "OTHER",
] as const;
export const ISSUE_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
] as const;
export const ISSUE_PRIORITIES = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
] as const;
export const ISSUE_SEVERITIES = [
  "TRIVIAL",
  "MINOR",
  "MAJOR",
  "CRITICAL",
  "BLOCKER",
] as const;

export const issueTypeSchema = z.enum(ISSUE_TYPES);
export const issueCategorySchema = z.enum(ISSUE_CATEGORIES);
export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export const issuePrioritySchema = z.enum(ISSUE_PRIORITIES);
export const issueSeveritySchema = z.enum(ISSUE_SEVERITIES);

const issueTitleSchema = z.string().trim().min(1).max(200);
const issueDescriptionSchema = z.string().trim().max(5000);
const issueLabelsSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(10);
const objectIdStringSchema = z.string().regex(/^[0-9a-fA-F]{24}$/);

export const createIssueSchema = z
  .object({
    title: issueTitleSchema,
    description: issueDescriptionSchema.default(""),
    type: issueTypeSchema,
    category: issueCategorySchema,
    priority: issuePrioritySchema.default("MEDIUM"),
    severity: issueSeveritySchema.default("MINOR"),
    labels: issueLabelsSchema.default([]),
    assigneeId: objectIdStringSchema.nullable().optional(),
  })
  .strict();

export const updateIssueSchema = z
  .object({
    title: issueTitleSchema.optional(),
    description: issueDescriptionSchema.optional(),
    type: issueTypeSchema.optional(),
    category: issueCategorySchema.optional(),
    status: issueStatusSchema.optional(),
    priority: issuePrioritySchema.optional(),
    severity: issueSeveritySchema.optional(),
    labels: issueLabelsSchema.optional(),
    assigneeId: objectIdStringSchema.nullable().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .refine(
    (value) =>
      value.title !== undefined ||
      value.description !== undefined ||
      value.type !== undefined ||
      value.category !== undefined ||
      value.status !== undefined ||
      value.priority !== undefined ||
      value.severity !== undefined ||
      value.labels !== undefined ||
      value.assigneeId !== undefined,
    { message: "At least one field must be provided for update." },
  );

export const RELEASE_STATUSES = ["DRAFT", "RELEASED"] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export const RELEASE_VERSION_REGEX = /^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$/;

export const createReleaseSchema = z
  .object({
    version: z.string().trim().regex(RELEASE_VERSION_REGEX),
    name: z.string().trim().min(1).max(120),
    notes: z.string().trim().max(5000).default(""),
    releaseDate: z.string().datetime().nullable().optional(),
  })
  .strict();

export const updateReleaseSchema = z
  .object({
    version: z.string().trim().regex(RELEASE_VERSION_REGEX).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(5000).optional(),
    releaseDate: z.string().datetime().nullable().optional(),
    lockVersion: z.number().int().min(1),
  })
  .strict();

export const linkReleaseIssueSchema = z
  .object({
    issueId: z.string().regex(/^[0-9a-fA-F]{24}$/),
  })
  .strict();

export const issueListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: issueStatusSchema.optional(),
  category: issueCategorySchema.optional(),
  priority: issuePrioritySchema.optional(),
  assigneeId: objectIdStringSchema.optional(),
  includeArchived: z.coerce.boolean().default(false),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type IssueType = z.infer<typeof issueTypeSchema>;
export type IssueCategory = z.infer<typeof issueCategorySchema>;
export type IssueStatus = z.infer<typeof issueStatusSchema>;
export type IssuePriority = z.infer<typeof issuePrioritySchema>;
export type IssueSeverity = z.infer<typeof issueSeveritySchema>;
export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
export type IssueListQuery = z.infer<typeof issueListQuerySchema>;

export const INVITABLE_ROLES = [
  "PROJECT_MANAGER",
  "DEVELOPER",
  "VIEWER",
] as const;
export const ASSIGNABLE_ROLES = [
  "ADMIN",
  "PROJECT_MANAGER",
  "DEVELOPER",
  "VIEWER",
] as const;

export const createInvitationSchema = z
  .object({
    email: emailSchema,
    role: z.enum(INVITABLE_ROLES),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(ASSIGNABLE_ROLES),
  })
  .strict();

export type InvitableRole = (typeof INVITABLE_ROLES)[number];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

const commentContentSchema = z.string().trim().min(1).max(2000);
const commentMentionsSchema = z
  .array(objectIdStringSchema)
  .max(10)
  .default([]);

export const createCommentSchema = z
  .object({
    content: commentContentSchema,
    mentionedUserIds: commentMentionsSchema,
  })
  .strict();

export const updateCommentSchema = z
  .object({
    content: commentContentSchema,
  })
  .strict();

export const commentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
  })
  .strict();

export const changeEmailSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newEmail: emailSchema,
  })
  .strict();

export const confirmEmailChangeSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();

export const deleteAccountSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    newPassword: z.string().min(12).max(128),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
