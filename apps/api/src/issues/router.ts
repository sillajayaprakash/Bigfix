import { z } from "zod";
import {
  createIssueSchema,
  issueListQuerySchema,
  updateIssueSchema,
} from "@bugtrack/contracts";
import { ObjectId, type Db } from "mongodb";
import { Router, type Request, type Response } from "express";
import {
  type IssueActivityDocument,
  type IssueDocument,
  type MembershipDocument,
  type ProjectDocument,
  type WorkspaceDocument,
  type WorkspaceRole,
} from "../auth/collections.js";
import {
  createAuthenticate,
  getAuthContext,
  requireCsrf,
} from "../auth/middleware.js";

const ISSUE_WRITE_ROLES: readonly WorkspaceRole[] = [
  "ADMIN",
  "PROJECT_MANAGER",
  "DEVELOPER",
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

function parseObjectId(value: string | string[] | undefined): ObjectId | null {
  if (typeof value !== "string" || !ObjectId.isValid(value)) {
    return null;
  }
  return new ObjectId(value);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toIssueDto(doc: IssueDocument) {
  return {
    id: doc._id.toHexString(),
    workspaceId: doc.workspaceId.toHexString(),
    projectId: doc.projectId.toHexString(),
    issueKey: doc.issueKey,
    title: doc.title,
    description: doc.description,
    type: doc.type,
    category: doc.category,
    categoryRevision: doc.categoryRevision,
    status: doc.status,
    priority: doc.priority,
    severity: doc.severity,
    labels: doc.labels,
    reporterId: doc.reporterId.toHexString(),
    assigneeId: doc.assigneeId ? doc.assigneeId.toHexString() : null,
    version: doc.version ?? 1,
    archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toActivityDto(doc: IssueActivityDocument) {
  return {
    id: doc._id.toHexString(),
    issueId: doc.issueId.toHexString(),
    actorId: doc.actorId.toHexString(),
    action: doc.action,
    changes: doc.changes,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function createIssueRouter(db: Db, _webOrigin: string): Router {
  void _webOrigin;
  const router = Router();
  const authenticate = createAuthenticate(db);
  const csrf = requireCsrf;

  const workspaces = db.collection<WorkspaceDocument>("workspaces");
  const memberships = db.collection<MembershipDocument>("memberships");
  const projects = db.collection<ProjectDocument>("projects");
  const issues = db.collection<IssueDocument>("issues");
  const activities = db.collection<IssueActivityDocument>("issue_activities");

  // GET /workspaces/:workspaceId/summary
  router.get(
    "/workspaces/:workspaceId/summary",
    authenticate,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        if (!workspaceId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const [issueAgg, projectAgg] = await Promise.all([
          issues
            .aggregate<{
              activeTotal: Array<{ count: number }>;
              archivedTotal: Array<{ count: number }>;
              byStatus: Array<{ _id: string; count: number }>;
              byPriority: Array<{ _id: string; count: number }>;
              byCategory: Array<{ _id: string; count: number }>;
            }>([
              { $match: { workspaceId } },
              {
                $facet: {
                  activeTotal: [
                    { $match: { archivedAt: null } },
                    { $count: "count" },
                  ],
                  archivedTotal: [
                    { $match: { archivedAt: { $ne: null } } },
                    { $count: "count" },
                  ],
                  byStatus: [
                    { $match: { archivedAt: null } },
                    { $group: { _id: "$status", count: { $sum: 1 } } },
                  ],
                  byPriority: [
                    { $match: { archivedAt: null } },
                    { $group: { _id: "$priority", count: { $sum: 1 } } },
                  ],
                  byCategory: [
                    { $match: { archivedAt: null } },
                    { $group: { _id: "$category", count: { $sum: 1 } } },
                  ],
                },
              },
            ])
            .toArray(),
          projects
            .aggregate<{ _id: string; count: number }>([
              { $match: { workspaceId } },
              { $group: { _id: "$status", count: { $sum: 1 } } },
            ])
            .toArray(),
        ]);

        const facet = issueAgg[0] ?? {
          activeTotal: [],
          archivedTotal: [],
          byStatus: [],
          byPriority: [],
          byCategory: [],
        };

        const toRecord = (rows: Array<{ _id: string; count: number }>) =>
          Object.fromEntries(rows.map((r) => [r._id, r.count]));

        const projectCounts = toRecord(projectAgg);

        response.status(200).json({
          success: true,
          data: {
            activeIssueCount: facet.activeTotal[0]?.count ?? 0,
            archivedIssueCount: facet.archivedTotal[0]?.count ?? 0,
            activeProjectCount: projectCounts.ACTIVE ?? 0,
            archivedProjectCount: projectCounts.ARCHIVED ?? 0,
            byStatus: toRecord(facet.byStatus),
            byPriority: toRecord(facet.byPriority),
            byCategory: toRecord(facet.byCategory),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  async function requireProjectContext(
    request: Request,
    response: Response,
  ): Promise<{
    userId: ObjectId;
    membership: MembershipDocument;
    project: ProjectDocument;
  } | null> {
    const auth = getAuthContext(response);
    if (!auth) {
      sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
      return null;
    }
    const workspaceId = parseObjectId(request.params.workspaceId);
    const projectId = parseObjectId(request.params.projectId);
    if (!workspaceId || !projectId) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }

    const membership = await memberships.findOne({
      workspaceId,
      userId: auth.user._id,
    });
    if (!membership) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }

    const [workspace, project] = await Promise.all([
      workspaces.findOne({ _id: workspaceId }),
      projects.findOne({ _id: projectId, workspaceId }),
    ]);
    if (!workspace || !project) {
      sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
      return null;
    }

    return { userId: auth.user._id, membership, project };
  }

  // GET /workspaces/:workspaceId/dashboard/activity
  router.get(
    "/workspaces/:workspaceId/dashboard/activity",
    authenticate,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        if (!workspaceId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const rawDays = request.query.days;
        const days =
          rawDays === undefined ? 14 : Number.parseInt(String(rawDays), 10);
        if (days !== 7 && days !== 14 && days !== 30) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "days must be 7, 14, or 30.",
          );
          return;
        }

        const activeProjects = await projects
          .find({ workspaceId, status: "ACTIVE" }, { projection: { _id: 1 } })
          .toArray();
        const activeProjectIds = activeProjects.map((p) => p._id);

        const now = new Date();
        const start = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() - (days - 1),
          ),
        );

        const [createdAgg, resolvedAgg] =
          activeProjectIds.length === 0
            ? [[], []]
            : await Promise.all([
              issues
                .aggregate<{ _id: string; count: number }>([
                  {
                    $match: {
                      workspaceId,
                      projectId: { $in: activeProjectIds },
                      archivedAt: null,
                      createdAt: { $gte: start },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        $dateToString: {
                          format: "%Y-%m-%d",
                          date: "$createdAt",
                        },
                      },
                      count: { $sum: 1 },
                    },
                  },
                ])
                .toArray(),
              issues
                .aggregate<{ _id: string; count: number }>([
                  {
                    $match: {
                      workspaceId,
                      projectId: { $in: activeProjectIds },
                      archivedAt: null,
                      status: "DONE",
                      updatedAt: { $gte: start },
                    },
                  },
                  {
                    $group: {
                      _id: {
                        $dateToString: {
                          format: "%Y-%m-%d",
                          date: "$updatedAt",
                        },
                      },
                      count: { $sum: 1 },
                    },
                  },
                ])
                .toArray(),
            ]);

        const createdMap = new Map(createdAgg.map((d) => [d._id, d.count]));
        const resolvedMap = new Map(resolvedAgg.map((d) => [d._id, d.count]));
        const series: Array<{
          date: string;
          created: number;
          resolved: number;
        }> = [];
        for (let i = 0; i < days; i++) {
          const day = new Date(start.getTime() + i * 86_400_000);
          const dateStr = day.toISOString().slice(0, 10);
          series.push({
            date: dateStr,
            created: createdMap.get(dateStr) ?? 0,
            resolved: resolvedMap.get(dateStr) ?? 0,
          });
        }

        response.status(200).json({
          success: true,
          message: "Dashboard activity loaded.",
          data: { days, series },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/issues
  router.get(
    "/workspaces/:workspaceId/issues",
    authenticate,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        if (!workspaceId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const normalizedQuery = {
          ...request.query,
          ...(request.query.assigneeId === "me"
            ? { assigneeId: auth.user._id.toHexString() }
            : {}),
        };
        const parsedQuery = issueListQuerySchema.safeParse(normalizedQuery);
        if (!parsedQuery.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid issue query parameters.",
          );
          return;
        }

        const includeArchivedProjects =
          request.query.includeArchivedProjects === "true";

        const { status, category, q, includeArchived, page, limit, assigneeId } =
          parsedQuery.data;

        const filter: Record<string, unknown> = { workspaceId };
        if (assigneeId === "me") {
          filter.assigneeId = auth.user._id;
        } else if (assigneeId) {
          const parsedAssignee = parseObjectId(assigneeId);
          if (!parsedAssignee) {
            sendError(
              response,
              400,
              "VALIDATION_ERROR",
              "Invalid assigneeId.",
            );
            return;
          }
          filter.assigneeId = parsedAssignee;
        }
        if (status) filter.status = status;
        if (category) filter.category = category;
        if (!includeArchived) {
          filter.archivedAt = null;
        }
        if (!includeArchivedProjects) {
          const activeProjects = await projects
            .find({ workspaceId, status: "ACTIVE" }, { projection: { _id: 1 } })
            .toArray();
          filter.projectId = { $in: activeProjects.map((p) => p._id) };
        }
        if (q && q.length > 0) {
          const escaped = escapeRegex(q);
          filter.$or = [
            { title: { $regex: escaped, $options: "i" } },
            { issueKey: { $regex: escaped, $options: "i" } },
          ];
        }

        const skip = (page - 1) * limit;
        const [items, totalItems] = await Promise.all([
          issues
            .find(filter)
            .sort({ updatedAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .toArray(),
          issues.countDocuments(filter),
        ]);

        const userIds = Array.from(
          new Set(
            items.flatMap((item) =>
              item.assigneeId
                ? [item.reporterId.toHexString(), item.assigneeId.toHexString()]
                : [item.reporterId.toHexString()],
            ),
          ),
        ).map((id) => new ObjectId(id));

        const userDocs =
          userIds.length > 0
            ? await db
              .collection<{ _id: ObjectId; name: string; isActive?: boolean }>(
                "users",
              )
              .find(
                { _id: { $in: userIds } },
                { projection: { _id: 1, name: 1, isActive: 1 } },
              )
              .toArray()
            : [];
        const userNameMap = new Map(
          userDocs.map((u) => [
            u._id.toHexString(),
            u.isActive === false ? "Deleted user" : u.name,
          ]),
        );

        response.status(200).json({
          success: true,
          message: "Workspace issues loaded.",
          data: {
            items: items.map((item) => ({
              ...toIssueDto(item),
              reporterName:
                userNameMap.get(item.reporterId.toHexString()) ?? "Deleted user",
              assigneeName: item.assigneeId
                ? (userNameMap.get(item.assigneeId.toHexString()) ??
                  "Deleted user")
                : null,
            })),
            pagination: {
              page,
              limit,
              totalItems,
              totalPages: Math.ceil(totalItems / limit),
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/repro-draft
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/repro-draft",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        const projectId = parseObjectId(request.params.projectId);
        if (!workspaceId || !projectId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const project = await projects.findOne({
          _id: projectId,
          workspaceId,
        });
        if (!project) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const body = (request.body ?? {}) as Record<string, unknown>;
        const rawTitle =
          typeof body.title === "string" ? body.title.trim() : "";
        const rawDesc =
          typeof body.description === "string" ? body.description.trim() : "";
        const cleanDesc = rawDesc
          .split(/\r?\n/)
          .filter(
            (line) =>
              !/^1\. Open project .+ in BugTrack\.$/.test(line.trim()) &&
              !/^2\. Reproduce: /.test(line.trim()) &&
              !/^3\. Observe the unexpected behavior\.$/.test(line.trim()) &&
              !/^4\. Compare actual result with expected behavior\.$/.test(line.trim()),
          )
          .map((line) => line.replace(/^3\. Context:\s*/, ""))
          .join("\n")
          .trim();
        if (rawTitle.length < 1 || rawTitle.length > 200 || rawDesc.length > 5000) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Title (1-200 chars) and description (max 5000 chars) are required.",
          );
          return;
        }

        const groqModel = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b";
        const groqTimeoutMs = Math.min(
          300_000,
          Math.max(
            5_000,
            Number.parseInt(process.env.GROQ_TIMEOUT_MS ?? "", 10) || 120_000,
          ),
        );
        try {
          const aiRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            signal: AbortSignal.timeout(groqTimeoutMs),
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            },
            body: JSON.stringify({
              model: groqModel,
              stream: false,
              max_completion_tokens: 350,
              temperature: 0.2,
              messages: [
                {
                  role: "system",
                  content:
                    "Write concise plain-text steps to REPRODUCE the reported issue ONLY. Format: optional 'Preconditions:' line, numbered user actions/observable system interactions (1., 2., ...), 'Expected result:', and 'Actual result:' (only if stated). Base strictly on the title/description; use placeholders instead of inventing data, and note missing info. NEVER suggest feature implementation, ML training plans, code changes, architecture, or root-cause analysis.",
                },
                {
                  role: "user",
                  content: `Title: ${rawTitle}\nDescription: ${cleanDesc || "None"}`,
                },
              ],
            }),
          });
          if (aiRes.ok) {
            const aiBody = (await aiRes.json()) as {
              choices?: Array<{
                finish_reason?: string | null;
                message?: { content?: string | null };
              }>;
            };
            const choice = aiBody.choices?.[0];
            const content = choice?.message?.content?.trim();
            const isComplete = choice?.finish_reason !== "length";
            const hasNumberedSteps = Boolean(
              content && /^\s*1\.\s+/m.test(content),
            );
            const looksLikeDevPlan = Boolean(
              content &&
              /\b(train a machine learning|implement the model|collect historical bug|architecture recommendation)\b/i.test(
                content,
              ),
            );
            if (content && isComplete && hasNumberedSteps && !looksLikeDevPlan) {
              response.status(200).json({
                success: true,
                message: "Reproduction draft generated.",
                data: { draft: content, source: "groq", model: groqModel },
              });
              return;
            }
          }
        } catch {
          // Fall back to deterministic rules
        }

        const draft = [
          `1. Open project ${project.key} in BugTrack.`,
          `2. Reproduce: ${rawTitle}.`,
          cleanDesc
            ? `3. Context: ${cleanDesc.slice(0, 300)}`
            : "3. Observe the unexpected behavior.",
          "4. Compare actual result with expected behavior.",
        ].join("\n");

        response.status(200).json({
          success: true,
          message: "Reproduction draft generated.",
          data: { draft, source: "rules" },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/projects/:projectId/issues/duplicates
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues/duplicates",
    authenticate,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        const projectId = parseObjectId(request.params.projectId);
        if (!workspaceId || !projectId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const project = await projects.findOne({
          _id: projectId,
          workspaceId,
        });
        if (!project) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const rawQ =
          typeof request.query.q === "string"
            ? String(request.query.q).trim()
            : "";
        if (rawQ.length < 2 || rawQ.length > 200) {
          response.status(200).json({
            success: true,
            message: "Possible duplicates loaded.",
            data: { items: [] },
          });
          return;
        }

        const rawMatches = await issues
          .find(
            {
              $text: { $search: rawQ },
              workspaceId,
              projectId,
            },
            {
              projection: {
                _id: 1,
                issueKey: 1,
                title: 1,
                status: 1,
                archivedAt: 1,
                score: { $meta: "textScore" },
              },
            },
          )
          .sort({ score: { $meta: "textScore" } })
          .limit(5)
          .toArray();

        const matches = (
          rawMatches as unknown as Array<{
            _id: ObjectId;
            issueKey: string;
            title: string;
            status: string;
            archivedAt: Date | null;
            score: number;
          }>
        ).filter((m) => m.score >= 1.0);

        response.status(200).json({
          success: true,
          message: "Possible duplicates loaded.",
          data: {
            items: matches.map((m) => ({
              id: m._id.toHexString(),
              issueKey: m.issueKey,
              title: m.title,
              status: m.status,
              archivedAt: m.archivedAt ? m.archivedAt.toISOString() : null,
              score: m.score,
            })),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/projects/:projectId/issues
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        const parsed = issueListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid query parameters.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const {
          q,
          status,
          category,
          priority,
          assigneeId,
          includeArchived,
          page,
          limit,
        } = parsed.data;

        const filter: Record<string, unknown> = {
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
        };
        if (!includeArchived) {
          filter.archivedAt = null;
        }
        if (status) filter.status = status;
        if (category) filter.category = category;
        if (priority) filter.priority = priority;
        if (assigneeId) filter.assigneeId = new ObjectId(assigneeId);
        if (q) {
          const escaped = escapeRegex(q);
          filter.$or = [
            { title: { $regex: escaped, $options: "i" } },
            { issueKey: { $regex: escaped, $options: "i" } },
          ];
        }

        const skip = (page - 1) * limit;
        const [items, total] = await Promise.all([
          issues
            .find(filter)
            .sort({ updatedAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .toArray(),
          issues.countDocuments(filter),
        ]);

        response.status(200).json({
          success: true,
          data: {
            items: items.map(toIssueDto),
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        if (!ISSUE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to create issues.",
          );
          return;
        }

        if (ctx.project.status === "ARCHIVED") {
          sendError(
            response,
            409,
            "PROJECT_ARCHIVED",
            "Cannot create issues in an archived project.",
          );
          return;
        }

        const parsed = createIssueSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid issue payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        let assigneeObjectId: ObjectId | null = null;
        if (parsed.data.assigneeId) {
          assigneeObjectId = new ObjectId(parsed.data.assigneeId);
          const assigneeMembership = await memberships.findOne({
            workspaceId: ctx.project.workspaceId,
            userId: assigneeObjectId,
          });
          if (!assigneeMembership) {
            sendError(
              response,
              400,
              "INVALID_ASSIGNEE",
              "Assignee must be a member of this workspace.",
            );
            return;
          }
        }

        const now = new Date();
        let createdIssue: IssueDocument | null = null;
        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            const updatedProject = await projects.findOneAndUpdate(
              {
                _id: ctx.project._id,
                workspaceId: ctx.project.workspaceId,
              },
              { $inc: { nextIssueNumber: 1 } },
              { returnDocument: "after", session },
            );

            if (!updatedProject || !updatedProject.nextIssueNumber) {
              throw new Error("Failed to allocate issue number.");
            }

            const issueKey = `${updatedProject.key}-${updatedProject.nextIssueNumber}`;
            const issueDoc: IssueDocument = {
              _id: new ObjectId(),
              workspaceId: ctx.project.workspaceId,
              projectId: ctx.project._id,
              issueKey,
              title: parsed.data.title,
              description: parsed.data.description,
              type: parsed.data.type,
              category: parsed.data.category,
              categoryRevision: 0,
              status: "OPEN",
              priority: parsed.data.priority,
              severity: parsed.data.severity,
              labels: parsed.data.labels,
              reporterId: ctx.userId,
              assigneeId: assigneeObjectId,
              version: 1,
              archivedAt: null,
              createdAt: now,
              updatedAt: now,
            };

            await issues.insertOne(issueDoc, { session });
            await activities.insertOne(
              {
                _id: new ObjectId(),
                workspaceId: ctx.project.workspaceId,
                projectId: ctx.project._id,
                issueId: issueDoc._id,
                actorId: ctx.userId,
                action: "CREATED",
                changes: [],
                createdAt: now,
              },
              { session },
            );

            createdIssue = issueDoc;
          });
        } finally {
          await session.endSession();
        }

        if (!createdIssue) {
          throw new Error("Issue creation transaction did not produce a record.");
        }

        response.status(201).json({
          success: true,
          data: { issue: toIssueDto(createdIssue) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // GET /workspaces/:workspaceId/projects/:projectId/issues/:issueId
  router.get(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId",
    authenticate,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        const issueId = parseObjectId(request.params.issueId);
        if (!issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const issue = await issues.findOne({
          _id: issueId,
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
        });
        if (!issue) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const issueActivities = await activities
          .find({ issueId: issue._id })
          .sort({ createdAt: -1 })
          .limit(50)
          .toArray();

        response.status(200).json({
          success: true,
          data: {
            issue: toIssueDto(issue),
            activities: issueActivities.map(toActivityDto),
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // PATCH /workspaces/:workspaceId/projects/:projectId/issues/:issueId
  router.patch(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        if (!ISSUE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to update issues.",
          );
          return;
        }

        const issueId = parseObjectId(request.params.issueId);
        if (!issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const parsed = updateIssueSchema.safeParse(request.body);
        if (!parsed.success) {
          sendError(
            response,
            400,
            "VALIDATION_ERROR",
            "Invalid issue update payload.",
            validationDetails(parsed.error.issues),
          );
          return;
        }

        const existing = await issues.findOne({
          _id: issueId,
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        if (existing.archivedAt !== null) {
          sendError(
            response,
            409,
            "ISSUE_ARCHIVED",
            "Archived issues are read-only.",
          );
          return;
        }

        const currentVersion = existing.version ?? 1;
        if (currentVersion !== parsed.data.expectedVersion) {
          sendError(
            response,
            409,
            "CONFLICT",
            "Issue was modified by another request. Refresh and try again.",
          );
          return;
        }

        let nextAssigneeId = existing.assigneeId;
        if (parsed.data.assigneeId !== undefined) {
          if (parsed.data.assigneeId === null) {
            nextAssigneeId = null;
          } else {
            const candidateId = new ObjectId(parsed.data.assigneeId);
            const assigneeMembership = await memberships.findOne({
              workspaceId: ctx.project.workspaceId,
              userId: candidateId,
            });
            if (!assigneeMembership) {
              sendError(
                response,
                400,
                "INVALID_ASSIGNEE",
                "Assignee must be a member of this workspace.",
              );
              return;
            }
            nextAssigneeId = candidateId;
          }
        }

        const changes: Array<{
          field: string;
          oldValue: unknown;
          newValue: unknown;
        }> = [];
        const updates: Partial<IssueDocument> = {};

        const track = <K extends keyof IssueDocument>(
          field: K,
          nextVal: IssueDocument[K],
        ) => {
          const prevVal = existing[field];
          if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
            changes.push({
              field: String(field),
              oldValue: prevVal instanceof ObjectId ? prevVal.toHexString() : prevVal,
              newValue: nextVal instanceof ObjectId ? nextVal.toHexString() : nextVal,
            });
            updates[field] = nextVal;
          }
        };

        if (parsed.data.title !== undefined) track("title", parsed.data.title);
        if (parsed.data.description !== undefined)
          track("description", parsed.data.description);
        if (parsed.data.type !== undefined) track("type", parsed.data.type);
        if (parsed.data.category !== undefined) {
          track("category", parsed.data.category);
          if (parsed.data.category !== existing.category) {
            updates.categoryRevision = existing.categoryRevision + 1;
          }
        }
        if (parsed.data.status !== undefined)
          track("status", parsed.data.status);
        if (parsed.data.priority !== undefined)
          track("priority", parsed.data.priority);
        if (parsed.data.severity !== undefined)
          track("severity", parsed.data.severity);
        if (parsed.data.labels !== undefined)
          track("labels", parsed.data.labels);
        if (parsed.data.assigneeId !== undefined)
          track("assigneeId", nextAssigneeId);

        if (changes.length === 0) {
          response.status(200).json({
            success: true,
            data: { issue: toIssueDto(existing) },
          });
          return;
        }

        const now = new Date();
        updates.updatedAt = now;

        const updated = await issues.findOneAndUpdate(
          {
            _id: existing._id,
            $or: [{ version: currentVersion }, { version: { $exists: false } }],
            archivedAt: null,
          },
          { $set: updates, $inc: { version: 1 } },
          { returnDocument: "after" },
        );

        if (!updated) {
          sendError(
            response,
            409,
            "CONFLICT",
            "Issue was modified by another request. Refresh and try again.",
          );
          return;
        }

        await activities.insertOne({
          _id: new ObjectId(),
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
          issueId: updated._id,
          actorId: ctx.userId,
          action: "UPDATED",
          changes,
          createdAt: now,
        });

        response.status(200).json({
          success: true,
          data: { issue: toIssueDto(updated) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/:issueId/archive
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/archive",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        if (!ISSUE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to archive issues.",
          );
          return;
        }

        const issueId = parseObjectId(request.params.issueId);
        if (!issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const existing = await issues.findOne({
          _id: issueId,
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        if (existing.archivedAt !== null) {
          response.status(200).json({
            success: true,
            data: { issue: toIssueDto(existing) },
          });
          return;
        }

        const now = new Date();
        const archived = await issues.findOneAndUpdate(
          { _id: existing._id, archivedAt: null },
          { $set: { archivedAt: now, updatedAt: now }, $inc: { version: 1 } },
          { returnDocument: "after" },
        );

        if (archived) {
          await activities.insertOne({
            _id: new ObjectId(),
            workspaceId: ctx.project.workspaceId,
            projectId: ctx.project._id,
            issueId: archived._id,
            actorId: ctx.userId,
            action: "ARCHIVED",
            changes: [],
            createdAt: now,
          });
        }

        response.status(200).json({
          success: true,
          data: { issue: toIssueDto(archived ?? existing) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/:issueId/restore
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/restore",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        if (!ISSUE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to restore issues.",
          );
          return;
        }

        const issueId = parseObjectId(request.params.issueId);
        if (!issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const now = new Date();
        const restored = await issues.findOneAndUpdate(
          {
            _id: issueId,
            workspaceId: ctx.project.workspaceId,
            projectId: ctx.project._id,
            archivedAt: { $ne: null },
          },
          { $set: { archivedAt: null, updatedAt: now } },
          { returnDocument: "after" },
        );
        if (!restored) {
          const existing = await issues.findOne({
            _id: issueId,
            workspaceId: ctx.project.workspaceId,
            projectId: ctx.project._id,
          });
          if (!existing) {
            sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
            return;
          }
          sendError(response, 409, "ISSUE_NOT_ARCHIVED", "Issue is already active.");
          return;
        }

        response.status(200).json({
          success: true,
          message: "Issue restored.",
          data: { issue: toIssueDto(restored) },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // DELETE /workspaces/:workspaceId/projects/:projectId/issues/:issueId
  router.delete(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId",
    authenticate,
    csrf,
    async (request, response, next) => {
      try {
        const ctx = await requireProjectContext(request, response);
        if (!ctx) return;

        if (!ISSUE_WRITE_ROLES.includes(ctx.membership.role)) {
          sendError(
            response,
            403,
            "FORBIDDEN",
            "You do not have permission to delete issues.",
          );
          return;
        }

        const issueId = parseObjectId(request.params.issueId);
        if (!issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const existing = await issues.findOne({
          _id: issueId,
          workspaceId: ctx.project.workspaceId,
          projectId: ctx.project._id,
        });
        if (!existing) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        if (existing.archivedAt === null) {
          sendError(
            response,
            409,
            "ISSUE_NOT_ARCHIVED",
            "Archive the issue before permanently deleting it.",
          );
          return;
        }

        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            const attAgg = await db
              .collection("attachments")
              .aggregate<{ totalBytes: number }>(
                [
                  { $match: { issueId, workspaceId: ctx.project.workspaceId } },
                  { $group: { _id: null, totalBytes: { $sum: "$sizeBytes" } } },
                ],
                { session },
              )
              .toArray();
            const bytesToRelease = attAgg[0]?.totalBytes ?? 0;

            await db
              .collection("attachments")
              .deleteMany({ issueId, workspaceId: ctx.project.workspaceId }, { session });
            await db
              .collection("comments")
              .deleteMany({ issueId, workspaceId: ctx.project.workspaceId }, { session });
            await db
              .collection("issue_activities")
              .deleteMany({ issueId, workspaceId: ctx.project.workspaceId }, { session });
            await issues.deleteOne(
              { _id: issueId, workspaceId: ctx.project.workspaceId, projectId: ctx.project._id },
              { session },
            );

            if (bytesToRelease > 0) {
              await db.collection("workspaces").updateOne(
                { _id: ctx.project.workspaceId },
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
          message: "Issue permanently deleted.",
        });
      } catch (error) {
        next(error);
      }
    },
  );

  // POST /workspaces/:workspaceId/projects/:projectId/issues/:issueId/ai-analyze
  router.post(
    "/workspaces/:workspaceId/projects/:projectId/issues/:issueId/ai-analyze",
    authenticate,
    requireCsrf,
    async (request, response, next) => {
      try {
        const auth = getAuthContext(response);
        if (!auth) {
          sendError(response, 401, "UNAUTHORIZED", "Authentication required.");
          return;
        }
        const workspaceId = parseObjectId(request.params.workspaceId);
        const projectId = parseObjectId(request.params.projectId);
        const issueId = parseObjectId(request.params.issueId);
        if (!workspaceId || !projectId || !issueId) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const membership = await memberships.findOne({
          workspaceId,
          userId: auth.user._id,
        });
        if (!membership) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const project = await projects.findOne({
          _id: projectId,
          workspaceId,
        });
        if (!project) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }
        const issue = await issues.findOne({
          _id: issueId,
          workspaceId: project.workspaceId,
          projectId: project._id,
        });
        if (!issue) {
          sendError(response, 404, "RESOURCE_NOT_FOUND", "Resource not found.");
          return;
        }

        const groqModel = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b";
        const groqApiKey = process.env.GROQ_API_KEY?.trim();
        const recentComments = await db
          .collection<{ body?: string; deletedAt?: Date | null }>("comments")
          .find({
            workspaceId: project.workspaceId,
            issueId: issue._id,
            deletedAt: null,
          })
          .sort({ createdAt: -1 })
          .limit(10)
          .toArray();

        const commentContext = recentComments
          .map((c) => (typeof c.body === "string" ? c.body.slice(0, 300) : ""))
          .filter(Boolean)
          .join("\n- ");

        const groqTimeoutMs = Math.min(
          300_000,
          Math.max(
            5_000,
            Number.parseInt(process.env.GROQ_TIMEOUT_MS ?? "", 10) || 120_000,
          ),
        );
        if (!groqApiKey) {
          sendError(response, 503, "AI_NOT_CONFIGURED", "Groq API key is not configured on the server.");
          return;
        }
        let aiRes: globalThis.Response;
        try {
          aiRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            signal: AbortSignal.timeout(groqTimeoutMs),
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqApiKey}`,
            },
            body: JSON.stringify({
              model: groqModel,
              stream: false,
              max_completion_tokens: 1800,
              temperature: 0.2,
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "system",
                  content:
                    "You are a practical AI debugging assistant. Return ONLY valid JSON with no intro or repetition. Never invent device details, error messages, or reproduction results. Keys: summary (1-2 sentences), evidenceFromIssue (string[], max 4 ONLY facts explicitly stated in the report; never convert assumptions into evidence; if unavailable use 'Not specified in the issue report.'), missingInformation (string[], max 4 specific, non-empty diagnostic questions), likelyRootCause (max 2 realistic, unverified hypotheses grounded in the issue—for mobile/UI click failures prefer standard click/pointer propagation, overlays, disabled state, and JS/network errors; never suggest touchstart, pointerdown, touch-action, or additional event handlers unless evidenced; each MUST include why plausible and a specific verification step), debuggingSteps (string[], max 4 practical steps—prioritize evidence collection via Chrome DevTools remote debugging, console errors, network requests/HTTP status codes, and desktop vs mobile comparison before any CSS changes; never tell users to press F12 on physical mobile devices or remove all CSS), suggestedSolution (max 3 items separating 'Diagnostic actions:' (experiments) from 'Conditional fixes:' (production fixes—every conditional fix MUST reference the hypothesis and evidence that would justify it; never prescribe CSS/JS changes as confirmed fixes without evidence)), suggestedTestCases (string[], max 3 items—never recommend removing all CSS), confidence (number 0-100, explicitly subjective and evidence-based), confidenceReasoning (1 short sentence explaining what missing info limits confidence, matching the numeric score; never say 'High confidence' if <= 75).",
                },
                {
                  role: "user",
                  content: [
                    `Title: ${issue.title.slice(0, 200)}`,
                    `Priority: ${issue.priority}`,
                    `Category: ${issue.category}`,
                    `Status: ${issue.status}`,
                    `Description: ${(issue.description || "None").slice(0, 2000)}`,
                    commentContext ? `Recent Comments:\n- ${commentContext}` : "",
                  ]
                    .filter(Boolean)
                    .join("\n"),
                },
              ],
            }),
          });
        } catch (err) {
          const isTimeout =
            err instanceof Error &&
            (err.name === "TimeoutError" || err.name === "AbortError");
          sendError(
            response,
            isTimeout ? 504 : 503,
            isTimeout ? "AI_TIMEOUT" : "AI_UNAVAILABLE",
            isTimeout
              ? "Groq AI request timed out. Please try again."
              : "Could not connect to the Groq AI service. Please try again later.",
          );
          return;
        }

        if (!aiRes.ok) {
          const providerMessage = aiRes.status === 429
            ? "Groq rate limit reached. Please wait and try again."
            : aiRes.status === 401 || aiRes.status === 403
              ? "Groq authentication failed. Check the GROQ_API_KEY environment variable."
              : "Groq AI provider returned an error.";
          console.error("Groq ai-analyze request failed", { status: aiRes.status });
          sendError(
            response,
            aiRes.status === 429 ? 429 : aiRes.status === 401 || aiRes.status === 403 ? 503 : 502,
            aiRes.status === 429 ? "AI_RATE_LIMITED" : "AI_PROVIDER_ERROR",
            providerMessage,
          );
          return;
        }

        const aiBody = (await aiRes.json()) as {
          choices?: Array<{
            finish_reason?: string | null;
            message?: { content?: string | null };
          }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const choice = aiBody.choices?.[0];
        console.info("Groq ai-analyze metadata", {
          status: aiRes.status,
          model: groqModel,
          requestId: aiRes.headers.get("x-request-id") ?? undefined,
          finish_reason: choice?.finish_reason,
          prompt_tokens: aiBody.usage?.prompt_tokens,
          completion_tokens: aiBody.usage?.completion_tokens,
        });
        if (choice?.finish_reason === "length") {
          sendError(
            response,
            502,
            "AI_INCOMPLETE_RESPONSE",
            "Groq response was truncated before completion.",
          );
          return;
        }
        const rawContent = choice?.message?.content?.trim();
        if (!rawContent) {
          sendError(
            response,
            502,
            "AI_INVALID_RESPONSE",
            "Groq returned an empty response.",
          );
          return;
        }

        const cleanedJson = rawContent
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        let parsedRaw: unknown;
        try {
          parsedRaw = JSON.parse(cleanedJson);
        } catch {
          sendError(
            response,
            502,
            "AI_INVALID_RESPONSE",
            "Groq returned invalid JSON.",
          );
          return;
        }

        const nonEmptyCompleteText = z
          .string()
          .trim()
          .min(1)
          .refine((val) => !/(?:^|\n)\s*[-*•]\s*$/.test(val), {
            message: "Unfinished bullet point",
          });

        const stringOrBullets = z.union([
          nonEmptyCompleteText,
          z
            .array(nonEmptyCompleteText)
            .min(1)
            .max(3)
            .transform((arr) => arr.join("\n")),
        ]);

        const structuredRootCauseSchema = z
          .array(
            z.object({
              hypothesis: nonEmptyCompleteText,
              unverified: z.boolean().optional(),
              verified_status: z.string().trim().optional(),
              whyPlausible: nonEmptyCompleteText.optional(),
              why_plausible: nonEmptyCompleteText.optional(),
              debuggingStepCheck: nonEmptyCompleteText.optional(),
              debugging_step_check: nonEmptyCompleteText.optional(),
            }),
          )
          .min(1)
          .max(3)
          .transform((arr) =>
            arr
              .map((item) => {
                const status =
                  item.unverified === false ? "Partially verified" : "Unverified hypothesis";
                const why = item.whyPlausible ?? item.why_plausible;
                const check = item.debuggingStepCheck ?? item.debugging_step_check;
                return [
                  `• [${status}] ${item.hypothesis}`,
                  why ? `  Why plausible: ${why}` : "",
                  check ? `  Verify: ${check}` : "",
                ]
                  .filter(Boolean)
                  .join("\n");
              })
              .join("\n\n"),
          );

        const filteredStringArray = (maxItems: number) =>
          z
            .array(z.string().trim())
            .transform((arr) =>
              arr
                .filter((s) => s.length > 0 && !/^(?:[-*•]+|\d+[.)])$/.test(s))
                .slice(0, maxItems),
            );

        const unsafeAiSuggestionRegex =
          /remove\s+all\s+(custom\s+)?css|global\s+pointer-events\s*:\s*none|pointer-events\s*:\s*none\s+globally|\btouchstart\b|\bpointerdown\b|\btouch-action\b|duplicate\s+(click|event)\s+handler/i;
        const negationPrefixRegex =
          /\b(?:do\s+not|don't|never|avoid|without|no|unnecessary|not\s+need(?:ed)?|should\s+not|rather\s+than|refrain\s+from|instead\s+of|not\s+recommend(?:ed|ing)?)\b/i;

        function detectUnsafeAiSuggestionCategory(text: string): string | null {
          for (const clause of text.split(/[\n!?]+|\.(?:\s|$)/)) {
            const trimmed = clause.trim();
            if (!trimmed) continue;
            const match = unsafeAiSuggestionRegex.exec(trimmed);
            if (!match || negationPrefixRegex.test(trimmed)) continue;
            const token = match[0].toLowerCase();
            if (token.includes("css")) return "remove_all_css";
            if (token.includes("pointer-events")) return "global_pointer_events";
            if (token.includes("touchstart")) return "touchstart";
            return "duplicate_handler";
          }
          return null;
        }

        function normalizeSuggestedSolution(raw: unknown): unknown {
          if (typeof raw === "string") {
            return raw.trim();
          }
          if (Array.isArray(raw)) {
            if (raw.length === 0) return raw;
            if (raw.every((item) => typeof item === "string")) {
              return raw
                .map((s) => s.trim())
                .filter(Boolean)
                .join("\n");
            }
            const formattedGroups: string[] = [];
            let hasContent = false;
            for (const entry of raw) {
              if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
                return raw;
              }
              const obj = entry as Record<string, unknown>;
              if (typeof obj.type === "string" && obj.type.trim()) {
                const heading = obj.type.trim().endsWith(":")
                  ? obj.type.trim()
                  : `${obj.type.trim()}:`;
                const items = Array.isArray(obj.items)
                  ? obj.items.filter((i): i is string => typeof i === "string" && i.trim().length > 0)
                  : typeof obj.items === "string" && obj.items.trim()
                    ? [obj.items.trim()]
                    : [];
                if (items.length > 0) hasContent = true;
                const bullets =
                  items.length > 0
                    ? items.map((i) => `- ${i.trim()}`).join("\n")
                    : "- None until diagnosis confirms the root cause.";
                formattedGroups.push(`${heading}\n${bullets}`);
              } else {
                const normalizedObj = normalizeSuggestedSolution(obj);
                if (typeof normalizedObj === "string" && normalizedObj.length > 0) {
                  hasContent = true;
                  formattedGroups.push(normalizedObj);
                }
              }
            }
            return hasContent ? formattedGroups.join("\n\n") : raw;
          }
          if (raw && typeof raw === "object") {
            const entries = Object.entries(raw as Record<string, unknown>);
            if (entries.length === 0) return raw;
            const formatted: string[] = [];
            let hasContent = false;
            for (const [key, val] of entries) {
              const heading = key.trim().endsWith(":") ? key.trim() : `${key.trim()}:`;
              const items = Array.isArray(val)
                ? val.filter((i): i is string => typeof i === "string" && i.trim().length > 0)
                : typeof val === "string" && val.trim()
                  ? [val.trim()]
                  : [];
              if (items.length > 0) hasContent = true;
              const bullets =
                items.length > 0
                  ? items.map((i) => `- ${i.trim()}`).join("\n")
                  : "- None until diagnosis confirms the root cause.";
              formatted.push(`${heading}\n${bullets}`);
            }
            return hasContent ? formatted.join("\n\n") : raw;
          }
          return raw;
        }

        const aiAnalysisSchema = z.object({
          summary: nonEmptyCompleteText,
          evidenceFromIssue: filteredStringArray(4).optional(),
          missingInformation: filteredStringArray(4).optional(),
          likelyRootCause: z.union([stringOrBullets, structuredRootCauseSchema]),
          debuggingSteps: filteredStringArray(4).optional(),
          suggestedSolution: z.preprocess(
            (val) => normalizeSuggestedSolution(val),
            nonEmptyCompleteText,
          ),
          suggestedTestCases: z
            .array(nonEmptyCompleteText)
            .min(1)
            .transform((arr) => arr.slice(0, 3)),
          confidence: z.preprocess(
            (val) =>
              typeof val === "string" ? Number(val.replace(/%/g, "").trim()) : val,
            z.number().finite().min(0).max(100),
          ),
          confidenceReasoning: nonEmptyCompleteText,
        }).superRefine((data, ctx) => {
          if (data.confidence <= 75 && /high confidence/i.test(data.confidenceReasoning)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["confidenceReasoning"],
              message: "Confidence reasoning must not claim high confidence when score <= 75.",
            });
          }
          const labeledFields: Array<{ field: string; text: string }> = [
            { field: "likelyRootCause", text: data.likelyRootCause },
            { field: "suggestedSolution", text: data.suggestedSolution },
            ...(data.debuggingSteps ?? []).map((text, idx) => ({
              field: `debuggingSteps[${idx}]`,
              text,
            })),
            ...data.suggestedTestCases.map((text, idx) => ({
              field: `suggestedTestCases[${idx}]`,
              text,
            })),
          ];
          for (const entry of labeledFields) {
            const category = detectUnsafeAiSuggestionCategory(entry.text);
            if (category) {
              console.warn("Groq ai-analyze unsafe suggestion rejected", {
                field: entry.field,
                category,
              });
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: [entry.field.split("[")[0] ?? entry.field],
                message: `AI analysis rejected unsafe suggestion (${category}) in ${entry.field}.`,
              });
              break;
            }
          }
        });

        const validated = aiAnalysisSchema.safeParse(parsedRaw);
        if (!validated.success) {
          console.warn(
            "Groq ai-analyze Zod validation failed",
            validated.error.issues.map((iss) => ({
              path: iss.path.join("."),
              code: iss.code,
              expected: "expected" in iss ? iss.expected : undefined,
              received: "received" in iss ? iss.received : undefined,
            })),
          );
          sendError(
            response,
            502,
            "AI_INVALID_RESPONSE",
            "Groq returned an incomplete or invalid analysis structure.",
          );
          return;
        }

        response.status(200).json({
          success: true,
          message: "AI analysis generated.",
          data: {
            source: "groq",
            model: groqModel,
            disclaimer: "AI-generated suggestion — not a verified fact.",
            analysis: validated.data,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
