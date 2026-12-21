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

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
