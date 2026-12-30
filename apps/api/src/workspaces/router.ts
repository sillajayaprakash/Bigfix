import { randomBytes } from "node:crypto";
import {
  createProjectSchema,
  createWorkspaceSchema,
  paginationSchema,
  updateProjectSchema,
  updateWorkspaceSchema,
} from "@bugtrack/contracts";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { Router, type Request, type Response } from "express";
import {
  type MembershipDocument,
  type ProjectDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../auth/collections.js";
import {
  createAllowedOrigin,
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";

const PROJECT_MANAGER_ROLES: readonly WorkspaceRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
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

function parseObjectId(value: string): ObjectId | undefined {
  return /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : undefined;
}

function isDuplicateKey(error: unknown): error is MongoServerError {
  return error instanceof MongoServerError && error.code === 11000;
}

function isSlugCollision(error: unknown): boolean {
  return (
    isDuplicateKey(error) &&
    Boolean(error.keyPattern?.slug || error.message.includes("workspaces_slug_unique"))
  );
}

function createSlugBase(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  if (base.length >= 3) {
    return base;
  }
  if (base.length > 0) {
    return `${base}-ws`;
  }
  return "workspace";
}

function createSlugCandidate(base: string, attempt: number): string {
  if (attempt === 0) {
    return base;
  }
  const suffix = randomBytes(4).toString("hex");
  const prefix = base.slice(0, 31).replace(/-+$/g, "") || "ws";
  return `${prefix}-${suffix}`;
}

function toWorkspaceResponse(
  workspace: WorkspaceDocument,
  role: WorkspaceRole,
) {
  return {
    id: workspace._id.toHexString(),
    name: workspace.name,
    slug: workspace.slug,
    ownerId: workspace.ownerId.toHexString(),
    ...(workspace.description === undefined
      ? {}
      : { description: workspace.description }),
    role,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString(),
  };
}

function toProjectResponse(project: ProjectDocument) {
  return {
    id: project._id.toHexString(),
    workspaceId: project.workspaceId.toHexString(),
    name: project.name,
    key: project.key,
    ...(project.description === undefined
      ? {}
      : { description: project.description }),
    createdBy: project.createdBy.toHexString(),
    status: project.status,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

function parsePagination(request: Request, response: Response) {
  const parsed = paginationSchema.safeParse(request.query);
  if (!parsed.success) {
    sendError(
      response,
      400,
      "VALIDATION_ERROR",
      "Pagination input is invalid.",
      validationDetails(parsed.error.issues),
    );
    return undefined;
  }
  return parsed.data;
}

function paginationData(page: number, limit: number, totalItems: number) {
  return {
    page,
    limit,
    totalItems,
    totalPages: Math.ceil(totalItems / limit),
  };
}

function isProjectManager(role: WorkspaceRole): boolean {
  return PROJECT_MANAGER_ROLES.includes(role);
}

export function createWorkspaceProjectRouter(
  db: Db,
  webOrigin: string,
): Router {
  const router = Router();
  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const memberships = db.collection<MembershipDocument>("memberships");
  const projects = db.collection<ProjectDocument>("projects");

  router.use(createAllowedOrigin(webOrigin));
  router.use(createAuthenticate(db));

  async function findMembership(
    workspaceId: ObjectId,
    userId: ObjectId,
  ): Promise<MembershipDocument | null> {
    return memberships.findOne({ workspaceId, userId });
  }

  async function findProjectAndMembership(
    projectIdValue: string,
    userId: ObjectId,
    response: Response,
  ): Promise<
    | { project: ProjectDocument; membership: MembershipDocument }
    | undefined
  > {
    const projectId = parseObjectId(projectIdValue);
    if (!projectId) {
      sendError(response, 404, "NOT_FOUND", "Project not found.");
      return undefined;
    }

    const project = await projects.findOne({ _id: projectId });
    if (!project) {
      sendError(response, 404, "NOT_FOUND", "Project not found.");
      return undefined;
    }

    const membership = await findMembership(project.workspaceId, userId);
    if (!membership) {
      sendError(response, 404, "NOT_FOUND", "Project not found.");
      return undefined;
    }
    return { project, membership };
  }

  router.post("/workspaces", requireCsrf, async (request, response) => {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
      return;
    }
    const parsed = createWorkspaceSchema.safeParse(request.body);
    if (!parsed.success) {
      sendError(
        response,
        400,
        "VALIDATION_ERROR",
        "Workspace input is invalid.",
        validationDetails(parsed.error.issues),
      );
      return;
    }

    const now = new Date();
    const baseSlug = createSlugBase(parsed.data.name);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const workspace: WorkspaceDocument = {
        _id: new ObjectId(),
        name: parsed.data.name,
        slug: createSlugCandidate(baseSlug, attempt),
        ownerId: auth.user._id,
        ...(parsed.data.description === undefined
          ? {}
          : { description: parsed.data.description }),
        createdAt: now,
        updatedAt: now,
      };
      const membership: MembershipDocument = {
        _id: new ObjectId(),
        workspaceId: workspace._id,
        userId: auth.user._id,
        role: "ADMIN",
        joinedAt: now,
      };
      const transaction = db.client.startSession();
      try {
        await transaction.withTransaction(async () => {
          await workspaces.insertOne(workspace, { session: transaction });
          await memberships.insertOne(membership, { session: transaction });
        });
        response.status(201).json({
          success: true,
          message: "Workspace created.",
          data: { workspace: toWorkspaceResponse(workspace, membership.role) },
        });
        return;
      } catch (error) {
        if (isSlugCollision(error) && attempt < 4) {
          continue;
        }
        if (isSlugCollision(error)) {
          sendError(
            response,
            409,
            "WORKSPACE_SLUG_UNAVAILABLE",
            "A unique workspace URL could not be generated. Try again.",
          );
          return;
        }
        throw error;
      } finally {
        await transaction.endSession();
      }
    }
  });

  router.get("/workspaces", async (request, response) => {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
      return;
    }
    const pagination = parsePagination(request, response);
    if (!pagination) {
      return;
    }
    const filter = { userId: auth.user._id };
    const [totalItems, membershipsPage] = await Promise.all([
      memberships.countDocuments(filter),
      memberships
        .find(filter)
        .sort({ joinedAt: -1, _id: 1 })
        .skip((pagination.page - 1) * pagination.limit)
        .limit(pagination.limit)
        .toArray(),
    ]);
    const workspaceIds = membershipsPage.map((membership) => membership.workspaceId);
    const workspaceDocuments =
      workspaceIds.length === 0
        ? []
        : await workspaces.find({ _id: { $in: workspaceIds } }).toArray();
    if (workspaceDocuments.length !== membershipsPage.length) {
      throw new Error("A workspace membership references a missing workspace.");
    }
    const workspaceMap = new Map(
      workspaceDocuments.map((workspace) => [workspace._id.toHexString(), workspace]),
    );
    const items = membershipsPage.map((membership) => {
      const workspace = workspaceMap.get(membership.workspaceId.toHexString());
      if (!workspace) {
        throw new Error("A workspace membership references a missing workspace.");
      }
      return toWorkspaceResponse(workspace, membership.role);
    });

    response.status(200).json({
      success: true,
      message: "Workspaces retrieved.",
      data: {
        items,
        pagination: paginationData(
          pagination.page,
          pagination.limit,
          totalItems,
        ),
      },
    });
  });

  router.get("/workspaces/:workspaceId", async (request, response) => {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
      return;
    }
    const workspaceId = parseObjectId(request.params.workspaceId ?? "");
    if (!workspaceId) {
      sendError(response, 404, "NOT_FOUND", "Workspace not found.");
      return;
    }
    const membership = await findMembership(workspaceId, auth.user._id);
    if (!membership) {
      sendError(response, 404, "NOT_FOUND", "Workspace not found.");
      return;
    }
    const workspace = await workspaces.findOne({ _id: workspaceId });
    if (!workspace) {
      sendError(response, 404, "NOT_FOUND", "Workspace not found.");
      return;
    }

    response.status(200).json({
      success: true,
      message: "Workspace retrieved.",
      data: { workspace: toWorkspaceResponse(workspace, membership.role) },
    });
  });

  router.patch(
    "/workspaces/:workspaceId",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const workspaceId = parseObjectId(request.params.workspaceId ?? "");
      if (!workspaceId) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      const membership = await findMembership(workspaceId, auth.user._id);
      if (!membership) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      if (membership.role !== "ADMIN") {
        sendError(response, 403, "FORBIDDEN", "Workspace admin permission is required.");
        return;
      }
      const parsed = updateWorkspaceSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Workspace input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }

      const update: {
        $set: { name?: string; description?: string; updatedAt: Date };
        $unset?: { description: "" };
      } = {
        $set: { updatedAt: new Date() },
      };
      if (parsed.data.name !== undefined) {
        update.$set.name = parsed.data.name;
      }
      if (parsed.data.description !== undefined) {
        if (parsed.data.description === null) {
          update.$unset = { description: "" };
        } else {
          update.$set.description = parsed.data.description;
        }
      }
      await workspaces.updateOne(
        { _id: workspaceId },
        update,
      );
      const workspace = await workspaces.findOne({ _id: workspaceId });
      if (!workspace) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      response.status(200).json({
        success: true,
        message: "Workspace updated.",
        data: { workspace: toWorkspaceResponse(workspace, membership.role) },
      });
    },
  );

  router.post(
    "/workspaces/:workspaceId/projects",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const workspaceId = parseObjectId(request.params.workspaceId ?? "");
      if (!workspaceId) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      const membership = await findMembership(workspaceId, auth.user._id);
      if (!membership) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      if (!isProjectManager(membership.role)) {
        sendError(response, 403, "FORBIDDEN", "Project manager permission is required.");
        return;
      }
      const parsed = createProjectSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Project input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }
      const now = new Date();
      const project: ProjectDocument = {
        _id: new ObjectId(),
        workspaceId,
        name: parsed.data.name,
        key: parsed.data.key,
        normalizedKey: parsed.data.key,
        ...(parsed.data.description === undefined
          ? {}
          : { description: parsed.data.description }),
        createdBy: auth.user._id,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      };
      try {
        await projects.insertOne(project);
      } catch (error) {
        if (
          isDuplicateKey(error) &&
          (error.keyPattern?.normalizedKey ||
            error.message.includes("projects_workspace_key_unique"))
        ) {
          sendError(
            response,
            409,
            "PROJECT_KEY_EXISTS",
            "That project key is already in use in this workspace.",
          );
          return;
        }
        throw error;
      }
      response.status(201).json({
        success: true,
        message: "Project created.",
        data: { project: toProjectResponse(project) },
      });
    },
  );

  router.get(
    "/workspaces/:workspaceId/projects",
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const workspaceId = parseObjectId(request.params.workspaceId ?? "");
      if (!workspaceId) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      const membership = await findMembership(workspaceId, auth.user._id);
      if (!membership) {
        sendError(response, 404, "NOT_FOUND", "Workspace not found.");
        return;
      }
      const pagination = parsePagination(request, response);
      if (!pagination) {
        return;
      }
      const filter = { workspaceId };
      const [totalItems, items] = await Promise.all([
        projects.countDocuments(filter),
        projects
          .find(filter)
          .sort({ updatedAt: -1, _id: 1 })
          .skip((pagination.page - 1) * pagination.limit)
          .limit(pagination.limit)
          .toArray(),
      ]);
      response.status(200).json({
        success: true,
        message: "Projects retrieved.",
        data: {
          items: items.map(toProjectResponse),
          pagination: paginationData(
            pagination.page,
            pagination.limit,
            totalItems,
          ),
        },
      });
    },
  );

  router.get("/projects/:projectId", async (request, response) => {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
      return;
    }
    const access = await findProjectAndMembership(
      request.params.projectId ?? "",
      auth.user._id,
      response,
    );
    if (!access) {
      return;
    }
    response.status(200).json({
      success: true,
      message: "Project retrieved.",
      data: { project: toProjectResponse(access.project) },
    });
  });

  router.patch(
    "/projects/:projectId",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const access = await findProjectAndMembership(
        request.params.projectId ?? "",
        auth.user._id,
        response,
      );
      if (!access) {
        return;
      }
      if (!isProjectManager(access.membership.role)) {
        sendError(response, 403, "FORBIDDEN", "Project manager permission is required.");
        return;
      }
      if (access.project.status === "ARCHIVED") {
        sendError(response, 409, "PROJECT_ARCHIVED", "Archived projects cannot be edited.");
        return;
      }
      const parsed = updateProjectSchema.safeParse(request.body);
      if (!parsed.success) {
        sendError(
          response,
          400,
          "VALIDATION_ERROR",
          "Project input is invalid.",
          validationDetails(parsed.error.issues),
        );
        return;
      }
      const set: { name?: string; description?: string; updatedAt: Date } = {
        updatedAt: new Date(),
      };
      const unset: { description?: "" } = {};
      if (parsed.data.name !== undefined) {
        set.name = parsed.data.name;
      }
      if (parsed.data.description !== undefined) {
        if (parsed.data.description === null) {
          unset.description = "";
        } else {
          set.description = parsed.data.description;
        }
      }
      await projects.updateOne(
        { _id: access.project._id, workspaceId: access.project.workspaceId },
        {
          $set: set,
          ...(Object.keys(unset).length === 0 ? {} : { $unset: unset }),
        },
      );
      const project = await projects.findOne({
        _id: access.project._id,
        workspaceId: access.project.workspaceId,
      });
      if (!project) {
        sendError(response, 404, "NOT_FOUND", "Project not found.");
        return;
      }
      response.status(200).json({
        success: true,
        message: "Project updated.",
        data: { project: toProjectResponse(project) },
      });
    },
  );

  router.post(
    "/projects/:projectId/archive",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const access = await findProjectAndMembership(
        request.params.projectId ?? "",
        auth.user._id,
        response,
      );
      if (!access) {
        return;
      }
      if (!isProjectManager(access.membership.role)) {
        sendError(response, 403, "FORBIDDEN", "Project manager permission is required.");
        return;
      }
      if (access.project.status === "ACTIVE") {
        const now = new Date();
        await projects.updateOne(
          {
            _id: access.project._id,
            workspaceId: access.project.workspaceId,
            status: "ACTIVE",
          },
          { $set: { status: "ARCHIVED", updatedAt: now } },
        );
      }
      const project = await projects.findOne({
        _id: access.project._id,
        workspaceId: access.project.workspaceId,
      });
      if (!project) {
        sendError(response, 404, "NOT_FOUND", "Project not found.");
        return;
      }
      response.status(200).json({
        success: true,
        message: "Project archived.",
        data: { project: toProjectResponse(project) },
      });
    },
  );

  router.post(
    "/projects/:projectId/restore",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const access = await findProjectAndMembership(
        request.params.projectId ?? "",
        auth.user._id,
        response,
      );
      if (!access) {
        return;
      }
      if (!isProjectManager(access.membership.role)) {
        sendError(response, 403, "FORBIDDEN", "Project manager permission is required.");
        return;
      }
      if (access.project.status !== "ARCHIVED") {
        sendError(response, 409, "PROJECT_NOT_ARCHIVED", "Project is already active.");
        return;
      }
      const now = new Date();
      const updated = await projects.findOneAndUpdate(
        {
          _id: access.project._id,
          workspaceId: access.project.workspaceId,
          status: "ARCHIVED",
        },
        { $set: { status: "ACTIVE", updatedAt: now } },
        { returnDocument: "after" },
      );
      if (!updated) {
        sendError(response, 409, "PROJECT_NOT_ARCHIVED", "Project is already active.");
        return;
      }
      response.status(200).json({
        success: true,
        message: "Project restored.",
        data: { project: toProjectResponse(updated) },
      });
    },
  );

  router.delete(
    "/projects/:projectId",
    requireCsrf,
    async (request, response) => {
      const auth = getAuthContext(response);
      if (!auth) {
        sendError(response, 401, "UNAUTHENTICATED", "Authentication is required.");
        return;
      }
      const access = await findProjectAndMembership(
        request.params.projectId ?? "",
        auth.user._id,
        response,
      );
      if (!access) {
        return;
      }
      if (!isProjectManager(access.membership.role)) {
        sendError(response, 403, "FORBIDDEN", "Project manager permission is required.");
        return;
      }
      if (access.project.status !== "ARCHIVED") {
        sendError(
          response,
          409,
          "PROJECT_NOT_ARCHIVED",
          "Archive the project before permanently deleting it.",
        );
        return;
      }

      const projectId = access.project._id;
      const workspaceId = access.project.workspaceId;
      const session = db.client.startSession();
      try {
        await session.withTransaction(async () => {
          const attAgg = await db
            .collection("attachments")
            .aggregate<{ totalBytes: number }>(
              [
                { $match: { projectId, workspaceId } },
                { $group: { _id: null, totalBytes: { $sum: "$sizeBytes" } } },
              ],
              { session },
            )
            .toArray();
          const bytesToRelease = attAgg[0]?.totalBytes ?? 0;

          await db.collection("attachments").deleteMany({ projectId, workspaceId }, { session });
          await db.collection("comments").deleteMany({ projectId, workspaceId }, { session });
          await db.collection("issue_activities").deleteMany({ projectId, workspaceId }, { session });
          await db.collection("issues").deleteMany({ projectId, workspaceId }, { session });
          await db.collection("releases").deleteMany({ projectId, workspaceId }, { session });
          await projects.deleteOne({ _id: projectId, workspaceId }, { session });

          if (bytesToRelease > 0) {
            await db.collection("workspaces").updateOne(
              { _id: workspaceId },
              { $inc: { attachmentBytesUsed: -bytesToRelease } },
              { session },
            );
          }
        });
      } finally {
        await session.endSession();
      }

      response.status(200).json({
        success: true,
        message: "Project permanently deleted.",
      });
    },
  );

  return router;
}
