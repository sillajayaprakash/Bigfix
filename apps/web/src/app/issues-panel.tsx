"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_SEVERITIES,
  ISSUE_STATUSES,
  ISSUE_TYPES,
  type IssueCategory,
  type IssuePriority,
  type IssueSeverity,
  type IssueStatus,
  type IssueType,
} from "@bugtrack/contracts";
import { AttachmentsPanel } from "./attachments-panel";
import { CommentsPanel } from "./comments-panel";
import { suggestCategoryByKeywords } from "./keyword-category-rules";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";

function formatStatusLabel(status: string): string {
  switch (status) {
    case "OPEN":
      return "Open";
    case "IN_PROGRESS":
      return "In Progress";
    case "IN_REVIEW":
      return "In Review";
    case "DONE":
      return "Done";
    default:
      return status;
  }
}

function formatPriorityLabel(priority: string): string {
  switch (priority) {
    case "CRITICAL":
      return "Critical";
    case "HIGH":
      return "High";
    case "MEDIUM":
      return "Medium";
    case "LOW":
      return "Low";
    default:
      return priority;
  }
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "OPEN":
      return `${ui.statusBadge} ${ui.badgeOpen}`;
    case "IN_PROGRESS":
      return `${ui.statusBadge} ${ui.badgeInProgress}`;
    case "IN_REVIEW":
      return `${ui.statusBadge} ${ui.badgeInReview}`;
    case "DONE":
      return `${ui.statusBadge} ${ui.badgeDone}`;
    default:
      return ui.statusBadge ?? "";
  }
}

function priorityBadgeClass(priority: string): string {
  switch (priority) {
    case "CRITICAL":
      return `${ui.statusBadge} ${ui.badgePriorityCritical}`;
    case "HIGH":
      return `${ui.statusBadge} ${ui.badgePriorityHigh}`;
    case "MEDIUM":
      return `${ui.statusBadge} ${ui.badgePriorityMedium}`;
    case "LOW":
      return `${ui.statusBadge} ${ui.badgePriorityLow}`;
    default:
      return ui.statusBadge ?? "";
  }
}

interface IssueRecord {
  id: string;
  workspaceId: string;
  projectId: string;
  issueKey: string;
  title: string;
  description: string;
  type: IssueType;
  category: IssueCategory;
  categoryRevision: number;
  status: IssueStatus;
  priority: IssuePriority;
  severity: IssueSeverity;
  labels: string[];
  reporterId: string;
  assigneeId: string | null;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface IssueActivityRecord {
  id: string;
  issueId: string;
  actorId: string;
  action: "CREATED" | "UPDATED" | "ARCHIVED";
  changes: Array<{
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }>;
  createdAt: string;
}

interface WorkspaceSummary {
  activeIssueCount: number;
  archivedIssueCount: number;
  activeProjectCount: number;
  archivedProjectCount: number;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
  byCategory: Record<string, number>;
}

interface IssuesPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string;
  projectId: string;
  projectKey: string;
  projectStatus: "ACTIVE" | "ARCHIVED";
  canWrite: boolean;
}

export function IssuesPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  projectId,
  projectKey,
  projectStatus,
  canWrite,
}: IssuesPanelProps) {
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    disclaimer: string;
    model: string;
    analysis: {
      summary?: string;
      evidenceFromIssue?: string[];
      missingInformation?: string[];
      likelyRootCause?: string;
      debuggingSteps?: string[];
      potentialCauses?: string[];
      suggestedSolution?: string;
      suggestedTestCases?: string[];
      fixRecommendation?: {
        technicalProblem?: string;
        suggestedFix?: string;
        codeSnippet?: string;
        regressionTests?: string[];
        risksAndAssumptions?: string;
      };
      suggestedCategory?: { category?: string; reason?: string };
      confidence?: string;
      confidenceReasoning?: string;
    };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<IssueType>("BUG");
  const [category, setCategory] = useState<IssueCategory | "">("");
  const [priority, setPriority] = useState<IssuePriority>("MEDIUM");
  const [severity, setSeverity] = useState<IssueSeverity>("MINOR");
  const [labelsInput, setLabelsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reproDraft, setReproDraft] = useState("");
  const [reproSource, setReproSource] = useState<"openai" | "rules" | null>(
    null,
  );
  const [reproLoading, setReproLoading] = useState(false);
  const [editingDetail, setEditingDetail] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editReproDraft, setEditReproDraft] = useState("");
  const [editReproSource, setEditReproSource] = useState<
    "openai" | "rules" | null
  >(null);

  const [selectedIssue, setSelectedIssue] = useState<IssueRecord | null>(null);
  const [activities, setActivities] = useState<IssueActivityRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "kanban" | "dashboard">(
    "list",
  );
  const [summary, setSummary] = useState<WorkspaceSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [activityDays, setActivityDays] = useState<7 | 14 | 30>(14);
  const [activitySeries, setActivitySeries] = useState<
    Array<{ date: string; created: number; resolved: number }>
  >([]);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "20");
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      if (includeArchived) params.set("includeArchived", "true");

      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues?${params.toString()}`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to load issues.");
        return;
      }
      setIssues(body.data.items);
      setTotalPages(body.data.pagination.totalPages);
    } catch {
      setError("Network error while loading issues.");
    } finally {
      setLoading(false);
    }
  }, [
    apiBaseUrl,
    workspaceId,
    projectId,
    page,
    search,
    statusFilter,
    categoryFilter,
    includeArchived,
  ]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  useEffect(() => {
    setSelectedIssue(null);
    setActivities([]);
    setPage(1);
  }, [projectId]);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const [res, actRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/v1/workspaces/${workspaceId}/summary`, {
          credentials: "include",
        }),
        fetch(
          `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/dashboard/activity?days=${activityDays}`,
          { credentials: "include" },
        ),
      ]);
      const body = await res.json();
      if (res.ok && body.success) {
        setSummary(body.data);
      }
      const actBody = await actRes.json();
      if (actRes.ok && actBody.success && Array.isArray(actBody.data?.series)) {
        setActivitySeries(actBody.data.series);
      }
    } catch {
      // Handled by main error banner if needed
    } finally {
      setSummaryLoading(false);
    }
  }, [apiBaseUrl, workspaceId, activityDays]);

  useEffect(() => {
    if (viewMode === "dashboard") {
      void loadSummary();
    }
  }, [viewMode, loadSummary]);

  async function handleGenerateRepro() {
    if (!title.trim()) {
      setError("Enter a title before generating reproduction steps.");
      return;
    }
    setReproLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({ title, description }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || "Failed to generate reproduction steps.");
        return;
      }
      setReproDraft(body.data.draft);
      setReproSource(body.data.source === "openai" ? "openai" : "rules");
    } catch {
      setError("Network error while generating reproduction steps.");
    } finally {
      setReproLoading(false);
    }
  }

  async function handleSaveDetail(e: FormEvent) {
    e.preventDefault();
    if (!selectedIssue) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            title: editTitle,
            description: editDescription,
            expectedVersion: selectedIssue.version,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || "Failed to update issue.");
        return;
      }
      setEditingDetail(false);
      setEditReproDraft("");
      setEditReproSource(null);
      await openIssueDetail(selectedIssue.id);
      await loadIssues();
    } catch {
      setError("Network error while updating issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGenerateEditRepro() {
    if (!editTitle.trim()) {
      setError("Enter a title before generating reproduction steps.");
      return;
    }
    setReproLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/repro-draft`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            title: editTitle,
            description: editDescription,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || "Failed to generate reproduction steps.");
        return;
      }
      setEditReproDraft(body.data.draft);
      setEditReproSource(body.data.source === "openai" ? "openai" : "rules");
    } catch {
      setError("Network error while generating reproduction steps.");
    } finally {
      setReproLoading(false);
    }
  }

  async function handleMoveIssue(issue: IssueRecord, nextStatus: IssueStatus) {
    if (issue.status === nextStatus || issue.archivedAt) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issue.id}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            status: nextStatus,
            expectedVersion: issue.version,
          }),
        },
      );
      const body = await res.json();
      if (res.status === 409) {
        setError(
          "This issue was updated by someone else. The board has been reloaded.",
        );
        await loadIssues();
        if (selectedIssue?.id === issue.id) {
          await openIssueDetail(issue.id);
        }
        return;
      }
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to move issue.");
        return;
      }
      await loadIssues();
      if (selectedIssue?.id === issue.id) {
        await openIssueDetail(issue.id);
      }
    } catch {
      setError("Network error while moving issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function openIssueDetail(issueId: string) {
    setDetailLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to load issue details.");
        return;
      }
      setSelectedIssue(body.data.issue);
      setActivities(body.data.activities);
    } catch {
      setError("Network error while loading issue details.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!category) {
      setError("Please select a category.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const labels = labelsInput
        .split(",")
        .map((l) => l.trim())
        .filter(Boolean);
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            title,
            description,
            type,
            category,
            priority,
            severity,
            labels,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to create issue.");
        return;
      }
      setTitle("");
      setDescription("");
      setCategory("");
      setLabelsInput("");
      setShowCreate(false);
      await loadIssues();
      await openIssueDetail(body.data.issue.id);
    } catch {
      setError("Network error while creating issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateIssue(
    patch: Partial<{
      status: IssueStatus;
      category: IssueCategory;
      priority: IssuePriority;
    }>,
  ) {
    if (!selectedIssue) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            ...patch,
            expectedVersion: selectedIssue.version,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to update issue.");
        return;
      }
      await loadIssues();
      await openIssueDetail(selectedIssue.id);
    } catch {
      setError("Network error while updating issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestoreIssue() {
    if (!selectedIssue) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}/restore`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to restore issue.");
        return;
      }
      await loadIssues();
      await openIssueDetail(selectedIssue.id);
    } catch {
      setError("Network error while restoring issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteIssuePermanently() {
    if (!selectedIssue) return;
    if (!window.confirm(`Permanently delete ${selectedIssue.issueKey}? This cannot be undone.`)) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to delete issue.");
        return;
      }
      setSelectedIssue(null);
      await loadIssues();
    } catch {
      setError("Network error while deleting issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchiveIssue() {
    if (!selectedIssue) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}/archive`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to archive issue.");
        return;
      }
      await loadIssues();
      await openIssueDetail(selectedIssue.id);
    } catch {
      setError("Network error while archiving issue.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAnalyzeWithAi() {
    if (!selectedIssue || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${selectedIssue.id}/ai-analyze`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setAiError(body.error?.message ?? body.message ?? "AI analysis failed.");
        return;
      }
      setAiResult(body.data);
    } catch {
      setAiError("Network error while running AI analysis.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <section className={styles.panel} style={{ marginTop: "1.5rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Issues ({projectKey})</h3>
          <p className={styles.muted} style={{ margin: "0.25rem 0 0" }}>
            Track bugs, tasks, and features.
          </p>
        </div>
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            className={ui.segmentedGroup}
            role="tablist"
            aria-label="Issue views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "list"}
              className={`${ui.segmentedTab} ${
                viewMode === "list" ? ui.segmentedTabActive : ""
              }`}
              onClick={() => setViewMode("list")}
            >
              List
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "kanban"}
              className={`${ui.segmentedTab} ${
                viewMode === "kanban" ? ui.segmentedTabActive : ""
              }`}
              onClick={() => {
                setSelectedIssue(null);
                setViewMode("kanban");
              }}
            >
              Kanban
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "dashboard"}
              className={`${ui.segmentedTab} ${
                viewMode === "dashboard" ? ui.segmentedTabActive : ""
              }`}
              onClick={() => {
                setSelectedIssue(null);
                setViewMode("dashboard");
              }}
            >
              Dashboard
            </button>
          </div>
          {canWrite && projectStatus === "ACTIVE" && !showCreate && (
            <button
              type="button"
              className={`${ui.button} ${ui.primaryButton}`}
              onClick={() => setShowCreate(true)}
            >
              <span aria-hidden="true">+</span> New Issue
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "1rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
            marginBottom: "1rem",
          }}
        >
          <label className={ui.field}>
            <span className={ui.label}>Title *</span>
            <input
              className={ui.input}
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary of the issue"
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Description</span>
            <textarea
              className={ui.textarea}
              rows={3}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Plain text details"
            />
          </label>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "0.75rem",
            }}
          >
            <label className={styles.fieldLabel}>
              Type *
              <select
                className={styles.input}
                value={type}
                onChange={(e) => setType(e.target.value as IssueType)}
              >
                {ISSUE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Category *
              <select
                className={styles.input}
                required
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
              >
                <option value="">Select category...</option>
                {ISSUE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {suggestCategoryByKeywords(title) && (
                <span className={styles.muted} style={{ fontSize: "0.78rem" }}>
                  Suggested by keyword rules: {suggestCategoryByKeywords(title)}
                </span>
              )}
            </label>
            <label className={styles.fieldLabel}>
              Priority
              <select
                className={styles.input}
                value={priority}
                onChange={(e) => setPriority(e.target.value as IssuePriority)}
              >
                {ISSUE_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.fieldLabel}>
              Severity
              <select
                className={styles.input}
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
              >
                {ISSUE_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={styles.fieldLabel}>
            Labels (comma-separated, max 10)
            <input
              className={styles.input}
              type="text"
              value={labelsInput}
              onChange={(e) => setLabelsInput(e.target.value)}
              placeholder="ui, auth"
            />
          </label>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className={`${ui.button} ${ui.secondaryButton}`}
              disabled={reproLoading}
              onClick={() => void handleGenerateRepro()}
            >
              {reproLoading ? "Generating..." : "Generate repro steps"}
            </button>
            <button
              type="submit"
              className={`${ui.button} ${ui.primaryButton}`}
              disabled={submitting}
            >
              {submitting ? "Creating..." : "Create Issue"}
            </button>
            <button
              type="button"
              className={`${ui.button} ${ui.secondaryButton}`}
              onClick={() => setShowCreate(false)}
            >
              Cancel
            </button>
          </div>
          {reproDraft && (
            <div
              style={{
                padding: "0.75rem",
                border: "1px dashed var(--border, #2a2f3a)",
                borderRadius: "8px",
                display: "grid",
                gap: "0.5rem",
              }}
            >
              <div className={styles.muted} style={{ fontSize: "0.8rem" }}>
                Reproduction steps draft (
                {reproSource === "openai"
                  ? "Generated by OpenAI"
                  : "Generated by free rules"}
                )
              </div>
              <textarea
                className={ui.textarea}
                aria-label="Editable reproduction steps draft"
                value={reproDraft}
                onChange={(e) => setReproDraft(e.target.value)}
              />
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${ui.button} ${ui.primaryButton}`}
                  onClick={() => {
                    if (
                      description.trim() &&
                      !window.confirm("Replace existing description with draft?")
                    ) {
                      return;
                    }
                    setDescription(reproDraft);
                    setReproDraft("");
                    setReproSource(null);
                  }}
                >
                  Apply to Description
                </button>
                <button
                  type="button"
                  className={`${ui.button} ${ui.secondaryButton}`}
                  onClick={() => {
                    setReproDraft("");
                    setReproSource(null);
                  }}
                >
                  Discard Draft
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {!showCreate && viewMode !== "dashboard" && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.5rem",
            marginBottom: "1rem",
            alignItems: "center",
          }}
        >
          <input
            className={ui.input}
            style={{ flex: "1 1 180px", maxWidth: "240px" }}
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search key or title..."
          />
          <select
            className={ui.select}
            style={{ flex: "0 1 150px", maxWidth: "160px" }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {ISSUE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatStatusLabel(s)}
              </option>
            ))}
          </select>
          <select
            className={ui.select}
            style={{ flex: "0 1 190px", maxWidth: "200px" }}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {ISSUE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        <label style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              setIncludeArchived(e.target.checked);
              setPage(1);
            }}
          />
          <span>Show archived</span>
        </label>
      </div>
      )}

      {!showCreate && viewMode === "dashboard" && (
        <div style={{ marginBottom: "1rem" }}>
          {summaryLoading || !summary ? (
            <p className={styles.muted}>Loading workspace summary...</p>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  padding: "0.75rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                }}
              >
                <div className={styles.muted}>Active Issues</div>
                <strong style={{ fontSize: "1.4rem" }}>
                  {summary.activeIssueCount}
                </strong>
                <div className={styles.muted} style={{ fontSize: "0.85rem" }}>
                  Archived: {summary.archivedIssueCount}
                </div>
              </div>
              <div
                style={{
                  padding: "0.75rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                }}
              >
                <div className={styles.muted}>Workspace Projects</div>
                <strong style={{ fontSize: "1.4rem" }}>
                  {summary.activeProjectCount}
                </strong>
                <div className={styles.muted} style={{ fontSize: "0.85rem" }}>
                  Archived: {summary.archivedProjectCount}
                </div>
              </div>
              <div
                style={{
                  padding: "0.75rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                }}
              >
                <div className={styles.muted} style={{ marginBottom: "0.5rem" }}>
                  By Status (Active)
                </div>
                <div style={{ display: "grid", gap: "0.45rem" }}>
                  {ISSUE_STATUSES.map((s) => {
                    const count = summary.byStatus[s] ?? 0;
                    const pct =
                      summary.activeIssueCount > 0
                        ? Math.round((count / summary.activeIssueCount) * 100)
                        : 0;
                    return (
                      <div key={s} style={{ fontSize: "0.85rem" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: "2px",
                          }}
                        >
                          <span>{formatStatusLabel(s)}</span>
                          <span>{count}</span>
                        </div>
                        <div
                          style={{
                            height: "5px",
                            borderRadius: "999px",
                            background: "rgba(148, 163, 184, 0.18)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              background: "#38bdf8",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div
                style={{
                  padding: "0.75rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                }}
              >
                <div className={styles.muted} style={{ marginBottom: "0.5rem" }}>
                  By Priority (Active)
                </div>
                <div style={{ display: "grid", gap: "0.45rem" }}>
                  {ISSUE_PRIORITIES.map((p) => {
                    const count = summary.byPriority[p] ?? 0;
                    const pct =
                      summary.activeIssueCount > 0
                        ? Math.round((count / summary.activeIssueCount) * 100)
                        : 0;
                    return (
                      <div key={p} style={{ fontSize: "0.85rem" }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: "2px",
                          }}
                        >
                          <span>{formatPriorityLabel(p)}</span>
                          <span>{count}</span>
                        </div>
                        <div
                          style={{
                            height: "5px",
                            borderRadius: "999px",
                            background: "rgba(148, 163, 184, 0.18)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              background: "#60a5fa",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {activitySeries.length > 0 && (
            <div
              style={{
                marginTop: "0.75rem",
                padding: "0.75rem",
                border: "1px solid var(--border, #2a2f3a)",
                borderRadius: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  marginBottom: "0.5rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                  <div className={styles.muted}>
                    {activityDays}-Day Activity (Created vs Resolved)
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", fontSize: "0.75rem" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", color: "#94a3b8" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#60a5fa", display: "inline-block" }} />
                      Created
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", color: "#94a3b8" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#34d399", display: "inline-block" }} />
                      Resolved
                    </span>
                  </div>
                </div>
                <div className={ui.segmentedTabs} role="group" aria-label="Activity date range">
                  {([7, 14, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      className={`${ui.segmentedTab} ${
                        activityDays === days ? ui.segmentedTabActive : ""
                      }`}
                      aria-pressed={activityDays === days}
                      onClick={() => setActivityDays(days)}
                    >
                      {days} Days
                    </button>
                  ))}
                </div>
              </div>
              {(() => {
                const maxVal = Math.max(
                  1,
                  ...activitySeries.map((d) => Math.max(d.created, d.resolved)),
                );
                const tickStep = Math.max(1, Math.ceil(maxVal / 4));
                const ticks: number[] = [];
                for (let t = 0; t <= maxVal; t += tickStep) {
                  ticks.push(t);
                }
                if (ticks[ticks.length - 1] !== maxVal) {
                  ticks.push(maxVal);
                }
                const leftPad = 24;
                const topPad = 8;
                const chartH = 72;
                const barSlot = Math.max(14, Math.floor(280 / Math.max(1, activitySeries.length)));
                const svgWidth = leftPad + activitySeries.length * barSlot + 8;
                const labelInterval = Math.max(1, Math.ceil(activitySeries.length / 5));

                return (
                  <svg
                    viewBox={`0 0 ${svgWidth} 104`}
                    style={{ width: "100%", height: "120px", display: "block" }}
                    role="img"
                    aria-label={`${activityDays}-day activity: ${activitySeries.reduce((s, d) => s + d.created, 0)} created, ${activitySeries.reduce((s, d) => s + d.resolved, 0)} resolved`}
                  >
                    {ticks.map((tick) => {
                      const y = topPad + chartH - (tick / maxVal) * chartH;
                      return (
                        <g key={`tick-${tick}`}>
                          <line
                            x1={leftPad}
                            y1={y}
                            x2={svgWidth - 4}
                            y2={y}
                            stroke="rgba(148, 163, 184, 0.16)"
                            strokeDasharray="2 2"
                          />
                          <text
                            x={leftPad - 4}
                            y={y + 3}
                            textAnchor="end"
                            fontSize="8"
                            fill="#94a3b8"
                          >
                            {tick}
                          </text>
                        </g>
                      );
                    })}
                    {activitySeries.map((day, idx) => {
                      const cH = Math.round((day.created / maxVal) * chartH);
                      const rH = Math.round((day.resolved / maxVal) * chartH);
                      const x = leftPad + idx * barSlot;
                      const barW = Math.max(4, Math.floor((barSlot - 4) / 2));
                      const showXLabel =
                        idx === 0 ||
                        idx === activitySeries.length - 1 ||
                        idx % labelInterval === 0;
                      const shortDate = day.date.slice(5);
                      return (
                        <g key={day.date}>
                          <title>{`${day.date}: ${day.created} created, ${day.resolved} resolved`}</title>
                          <rect
                            x={x + 1}
                            y={topPad + chartH - cH}
                            width={barW}
                            height={cH}
                            fill="#38bdf8"
                            rx={1}
                          />
                          <rect
                            x={x + 2 + barW}
                            y={topPad + chartH - rH}
                            width={barW}
                            height={rH}
                            fill="#4ade80"
                            rx={1}
                          />
                          {showXLabel && (
                            <text
                              x={x + barSlot / 2}
                              y={topPad + chartH + 14}
                              textAnchor="middle"
                              fontSize="8"
                              fill="#94a3b8"
                            >
                              {shortDate}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
              <p className={styles.muted} style={{ fontSize: "0.8rem", margin: "0.25rem 0 0" }}>
                Total created: {activitySeries.reduce((s, d) => s + d.created, 0)} · Total resolved: {activitySeries.reduce((s, d) => s + d.resolved, 0)}
              </p>
            </div>
          )}
        </div>
      )}

      {!showCreate && viewMode === "kanban" && (
        <div className={ui.kanbanBoard} style={{ marginBottom: "1rem" }}>
          {ISSUE_STATUSES.map((colStatus) => {
            const colIssues = issues.filter(
              (i) => !i.archivedAt && i.status === colStatus,
            );
            return (
              <div
                key={colStatus}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!canWrite) return;
                  const droppedId = e.dataTransfer.getData("text/plain");
                  const found = issues.find((i) => i.id === droppedId);
                  if (found) void handleMoveIssue(found, colStatus);
                }}
                style={{
                  padding: "0.75rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                  minHeight: "160px",
                }}
              >
                <h4 style={{ margin: "0 0 0.5rem" }}>
                  {formatStatusLabel(colStatus)} ({colIssues.length})
                </h4>
                <div style={{ display: "grid", gap: "0.5rem" }}>
                  {colIssues.length === 0 && (
                    <p
                      className={styles.muted}
                      style={{ fontSize: "0.85rem", margin: 0 }}
                    >
                      No issues
                    </p>
                  )}
                  {colIssues.map((item) => (
                    <div
                      key={item.id}
                      draggable={canWrite}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", item.id)
                      }
                      style={{
                        padding: "0.6rem",
                        border: "1px solid var(--border, #2a2f3a)",
                        borderRadius: "6px",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void openIssueDetail(item.id)}
                        style={{
                          background: "none",
                          border: "none",
                          color: "inherit",
                          padding: 0,
                          textAlign: "left",
                          cursor: "pointer",
                          fontWeight: 600,
                        }}
                      >
                        {item.issueKey}: {item.title}
                      </button>
                      <div
                        style={{
                          display: "flex",
                          gap: "0.35rem",
                          flexWrap: "wrap",
                          alignItems: "center",
                          marginTop: "0.35rem",
                        }}
                      >
                        <span className={priorityBadgeClass(item.priority)}>
                          {formatPriorityLabel(item.priority)}
                        </span>
                        <span className={styles.badge}>{item.category}</span>
                        <span
                          className={styles.muted}
                          style={{ fontSize: "0.75rem" }}
                        >
                          {item.assigneeId ? "Assigned" : "Unassigned"}
                        </span>
                      </div>
                      {canWrite && (
                        <select
                          aria-label={`Move ${item.issueKey} to status`}
                          className={styles.input}
                          style={{ marginTop: "0.4rem", fontSize: "0.8rem" }}
                          value={item.status}
                          disabled={submitting}
                          onChange={(e) =>
                            void handleMoveIssue(
                              item,
                              e.target.value as IssueStatus,
                            )
                          }
                        >
                          {ISSUE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              Move to {s}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!showCreate && viewMode === "list" && (loading ? (
        <p className={styles.muted}>Loading issues...</p>
      ) : issues.length === 0 ? (
        <div className={ui.emptyState}>
          <p style={{ margin: 0 }}>No issues yet</p>
          {canWrite && projectStatus === "ACTIVE" && (
            <button
              type="button"
              className={`${ui.button} ${ui.primaryButton}`}
              onClick={() => setShowCreate(true)}
            >
              New issue
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: "grid", gap: "0.4rem" }}>
          <div className={ui.issueTableHeader} aria-hidden="true">
            <span>Key</span>
            <span>Title</span>
            <span>Status</span>
            <span>Priority</span>
            <span>Assignee</span>
          </div>
          {issues.map((item) => (
            <button
              key={item.id}
              type="button"
              className={ui.issueTableRow}
              onClick={() => void openIssueDetail(item.id)}
              style={{
                border:
                  selectedIssue?.id === item.id
                    ? "1px solid var(--accent, #6366f1)"
                    : "1px solid var(--border, #2a2f3a)",
              }}
            >
              <strong>{item.issueKey}</strong>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>{item.title}</div>
                <div className={styles.muted} style={{ fontSize: "0.8rem" }}>
                  {item.type} · {item.category}
                </div>
              </div>
              <span
                className={
                  item.archivedAt
                    ? ui.statusBadge
                    : statusBadgeClass(item.status)
                }
              >
                {item.archivedAt ? "Archived" : formatStatusLabel(item.status)}
              </span>
              <span className={priorityBadgeClass(item.priority)}>
                {formatPriorityLabel(item.priority)}
              </span>
              <span className={styles.muted} style={{ fontSize: "0.8rem" }}>
                {item.assigneeId ? "Assigned" : "Unassigned"}
              </span>
            </button>
          ))}
        </div>
      ))}

      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            gap: "0.5rem",
            marginTop: "0.75rem",
            alignItems: "center",
          }}
        >
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className={styles.muted}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}

      {detailLoading && <p className={styles.muted}>Loading issue detail...</p>}

      {selectedIssue && !detailLoading && (
        <div
          style={{
            marginTop: "1.25rem",
            padding: "1rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "0.75rem",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                className={styles.muted}
                style={{ fontSize: "0.8rem", marginBottom: "0.2rem" }}
              >
                {projectKey} / {selectedIssue.issueKey}
              </div>
              <h4 style={{ margin: 0 }}>
                {selectedIssue.issueKey}: {selectedIssue.title}
              </h4>
              <p className={styles.muted} style={{ margin: "0.25rem 0" }}>
                Type: {selectedIssue.type} · Priority: {formatPriorityLabel(selectedIssue.priority)}{" "}
                · Severity: {selectedIssue.severity}
              </p>
            </div>
            {canWrite && !selectedIssue.archivedAt && (
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => {
                    setEditTitle(selectedIssue.title);
                    setEditDescription(selectedIssue.description);
                    setEditReproDraft("");
                    setEditReproSource(null);
                    setEditingDetail((prev) => !prev);
                  }}
                >
                  {editingDetail ? "Cancel Edit" : "Edit Issue"}
                </button>
                {selectedIssue.archivedAt ? (
                  <>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={submitting}
                      onClick={() => void handleRestoreIssue()}
                    >
                      Restore Issue
                    </button>
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={submitting}
                      onClick={() => void handleDeleteIssuePermanently()}
                    >
                      Delete Permanently
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={submitting}
                    onClick={() => void handleArchiveIssue()}
                  >
                    Archive Issue
                  </button>
                )}
              </div>
            )}
          </div>

          {editingDetail && (
            <form
              onSubmit={handleSaveDetail}
              style={{
                display: "grid",
                gap: "0.75rem",
                marginTop: "0.75rem",
                padding: "0.9rem",
                border: "1px solid var(--border, #2a2f3a)",
                borderRadius: "8px",
              }}
            >
              <label className={ui.field}>
                <span className={ui.label}>Title *</span>
                <input
                  className={ui.input}
                  type="text"
                  required
                  maxLength={200}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </label>
              <label className={ui.field}>
                <span className={ui.label}>Description</span>
                <textarea
                  className={ui.textarea}
                  rows={4}
                  maxLength={5000}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${ui.button} ${ui.secondaryButton}`}
                  disabled={reproLoading}
                  onClick={() => void handleGenerateEditRepro()}
                >
                  {reproLoading ? "Generating..." : "Generate repro steps"}
                </button>
                <button
                  type="submit"
                  className={`${ui.button} ${ui.primaryButton}`}
                  disabled={submitting}
                >
                  {submitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
              {editReproDraft && (
                <div
                  style={{
                    padding: "0.75rem",
                    border: "1px dashed var(--border, #2a2f3a)",
                    borderRadius: "8px",
                    display: "grid",
                    gap: "0.5rem",
                  }}
                >
                  <div className={styles.muted} style={{ fontSize: "0.8rem" }}>
                    Reproduction steps draft (
                    {editReproSource === "openai"
                      ? "Generated by OpenAI"
                      : "Generated by free rules"}
                    )
                  </div>
                  <textarea
                    className={ui.textarea}
                    aria-label="Editable edit reproduction steps draft"
                    value={editReproDraft}
                    onChange={(e) => setEditReproDraft(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`${ui.button} ${ui.primaryButton}`}
                      onClick={() => {
                        if (
                          editDescription.trim() &&
                          !window.confirm(
                            "Replace existing description with draft?",
                          )
                        ) {
                          return;
                        }
                        setEditDescription(editReproDraft);
                        setEditReproDraft("");
                        setEditReproSource(null);
                      }}
                    >
                      Apply to Description
                    </button>
                    <button
                      type="button"
                      className={`${ui.button} ${ui.secondaryButton}`}
                      onClick={() => {
                        setEditReproDraft("");
                        setEditReproSource(null);
                      }}
                    >
                      Discard Draft
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
          <div className={ui.detailGrid}>
            <div style={{ minWidth: 0 }}>
              <p style={{ whiteSpace: "pre-wrap", marginTop: 0 }}>
                {selectedIssue.description || "No description provided."}
              </p>

              {selectedIssue.labels.length > 0 && (
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  {selectedIssue.labels.map((label) => (
                    <span key={label} className={styles.badge}>
                      {label}
                    </span>
                  ))}
                </div>
              )}

              <p
                className={styles.muted}
                style={{
                  marginTop: "0.75rem",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "6px",
                  border: "1px dashed var(--border, #2a2f3a)",
                  fontSize: "0.85rem",
                }}
              >
                Category suggestions are rule-based; you can choose or change the category manually.
              </p>
            </div>

            <aside
              className={ui.detailProperties}
              aria-label="Issue properties"
            >
              <h5 style={{ margin: 0, fontSize: "0.9rem" }}>Properties</h5>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Status: </span>
                <strong>
                  {selectedIssue.archivedAt
                    ? "Archived"
                    : formatStatusLabel(selectedIssue.status)}
                </strong>
              </div>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Priority: </span>
                <strong>{formatPriorityLabel(selectedIssue.priority)}</strong>
              </div>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Severity: </span>
                <strong>{selectedIssue.severity}</strong>
              </div>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Category: </span>
                <strong>{selectedIssue.category}</strong>
              </div>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Type: </span>
                <strong>{selectedIssue.type}</strong>
              </div>
              <div style={{ fontSize: "0.85rem" }}>
                <span className={styles.muted}>Assignee: </span>
                <strong>
                  {selectedIssue.assigneeId ? "Assigned" : "Unassigned"}
                </strong>
              </div>
            </aside>
          </div>

          {canWrite && !selectedIssue.archivedAt && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "0.75rem",
                marginTop: "0.75rem",
              }}
            >
              <label className={styles.fieldLabel}>
                Status
                <select
                  className={styles.input}
                  disabled={submitting}
                  value={selectedIssue.status}
                  onChange={(e) =>
                    void handleUpdateIssue({
                      status: e.target.value as IssueStatus,
                    })
                  }
                >
                  {ISSUE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Category
                <select
                  className={styles.input}
                  disabled={submitting}
                  value={selectedIssue.category}
                  onChange={(e) =>
                    void handleUpdateIssue({
                      category: e.target.value as IssueCategory,
                    })
                  }
                >
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.fieldLabel}>
                Priority
                <select
                  className={styles.input}
                  disabled={submitting}
                  value={selectedIssue.priority}
                  onChange={(e) =>
                    void handleUpdateIssue({
                      priority: e.target.value as IssuePriority,
                    })
                  }
                >
                  {ISSUE_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div style={{ marginTop: "1rem" }}>
            <h5 style={{ margin: "0 0 0.5rem" }}>Activity History</h5>
            {activities.length === 0 ? (
              <p className={styles.muted}>No activity recorded.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: "1.25rem" }}>
                {activities.map((act) => (
                  <li key={act.id} style={{ marginBottom: "0.35rem" }}>
                    <strong>{act.action}</strong>{" "}
                    <span className={styles.muted}>
                      ({new Date(act.createdAt).toLocaleString()})
                    </span>
                    {act.changes.length > 0 && (
                      <span>
                        {" "}
                        —{" "}
                        {act.changes
                          .map(
                            (c) =>
                              `${c.field}: ${String(c.oldValue ?? "none")} -> ${String(c.newValue ?? "none")}`,
                          )
                          .join(", ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              border: "1px solid var(--info-border)",
              borderRadius: "10px",
              background: "var(--surface-card)",
              display: "grid",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                <h5 style={{ margin: 0 }}>AI Analysis</h5>
                {aiResult?.analysis.confidence !== undefined && (
                  <span className={ui.statusBadge}>
                    {aiResult.analysis.confidence}% confidence
                  </span>
                )}
              </div>
              <button
                type="button"
                className={`${ui.button} ${ui.primaryButton}`}
                disabled={aiLoading}
                onClick={() => void handleAnalyzeWithAi()}
              >
                {aiLoading ? "Analyzing..." : aiResult ? "Re-analyze with AI" : "Analyze with AI"}
              </button>
            </div>
            {aiError && (
              <div className={styles.errorBanner} role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <span>{aiError}</span>
                <button type="button" className={styles.secondaryButton} onClick={() => void handleAnalyzeWithAi()}>
                  Retry
                </button>
              </div>
            )}
            {aiResult && (
              <div style={{ display: "grid", gap: "0.75rem", fontSize: "0.88rem" }}>
                <div style={{ color: "#fbbf24", fontSize: "0.82rem", fontWeight: 500 }}>
                  {aiResult.disclaimer}
                </div>
                {aiResult.analysis.summary && (
                  <div>
                    <strong>Issue Understanding</strong>
                    <p style={{ margin: "0.25rem 0 0" }}>{aiResult.analysis.summary}</p>
                  </div>
                )}
                {(() => {
                  const evidenceItems = (aiResult.analysis.evidenceFromIssue ?? []).filter(
                    (s) => s.trim().length > 0,
                  );
                  if (evidenceItems.length === 0) return null;
                  return (
                    <div>
                      <strong>Evidence from Issue</strong>
                      <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.2rem" }}>
                        {evidenceItems.map((ev, i) => <li key={i}>{ev}</li>)}
                      </ul>
                    </div>
                  );
                })()}
                {(() => {
                  const missingItems = (aiResult.analysis.missingInformation ?? []).filter(
                    (s) => s.trim().length > 0 && !/^(?:[-*•]+|\d+[.)])$/.test(s.trim()),
                  );
                  return (
                    <details>
                      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                        Missing Information ({missingItems.length})
                      </summary>
                      {missingItems.length === 0 ? (
                        <p className={styles.muted} style={{ margin: "0.35rem 0 0" }}>
                          No additional information identified.
                        </p>
                      ) : (
                        <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.2rem" }}>
                          {missingItems.map((mi, i) => <li key={i}>{mi}</li>)}
                        </ul>
                      )}
                    </details>
                  );
                })()}
                {aiResult.analysis.likelyRootCause && (
                  <div>
                    <strong>Possible Root Causes (Hypotheses)</strong>
                    <p style={{ margin: "0.25rem 0 0", whiteSpace: "pre-wrap" }}>{aiResult.analysis.likelyRootCause}</p>
                  </div>
                )}
                {(() => {
                  const debugItems = (aiResult.analysis.debuggingSteps ?? []).filter(
                    (s) => s.trim().length > 0,
                  );
                  if (debugItems.length === 0) return null;
                  return (
                    <details open>
                      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                        Debugging Steps ({debugItems.length})
                      </summary>
                      <ol style={{ margin: "0.35rem 0 0", paddingLeft: "1.25rem" }}>
                        {debugItems.map((step, i) => <li key={i}>{step}</li>)}
                      </ol>
                    </details>
                  );
                })()}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem", marginTop: "0.35rem" }}>
                  {aiResult.analysis.suggestedSolution && (
                    <div>
                      <strong>Suggested Solutions</strong>
                      <p style={{ margin: "0.25rem 0 0", whiteSpace: "pre-wrap" }}>{aiResult.analysis.suggestedSolution}</p>
                    </div>
                  )}
                  {(() => {
                    const testCases = (aiResult.analysis.suggestedTestCases ?? []).filter(
                      (s) => s.trim().length > 0,
                    );
                    if (testCases.length === 0) return null;
                    return (
                      <div>
                        <strong>Suggested Test Cases</strong>
                        <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.2rem" }}>
                          {testCases.map((tc, i) => <li key={i}>{tc}</li>)}
                        </ul>
                      </div>
                    );
                  })()}
                </div>
                {aiResult.analysis.confidenceReasoning && (
                  <p className={styles.muted} style={{ margin: 0 }}>
                    {aiResult.analysis.confidenceReasoning}
                  </p>
                )}
              </div>
            )}
          </div>

          <AttachmentsPanel
            apiBaseUrl={apiBaseUrl}
            csrfToken={csrfToken}
            workspaceId={workspaceId}
            projectId={projectId}
            issueId={selectedIssue.id}
            canWrite={canWrite}
            isReadOnly={
              projectStatus === "ARCHIVED" || selectedIssue.archivedAt !== null
            }
          />

          <CommentsPanel
            apiBaseUrl={apiBaseUrl}
            csrfToken={csrfToken}
            workspaceId={workspaceId}
            projectId={projectId}
            issueId={selectedIssue.id}
            canWrite={canWrite}
            isReadOnly={
              projectStatus === "ARCHIVED" || selectedIssue.archivedAt !== null
            }
          />
        </div>
      )}
    </section>
  );
}
