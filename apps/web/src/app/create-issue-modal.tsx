"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  type IssueCategory,
  type IssuePriority,
} from "@bugtrack/contracts";
import { suggestCategoryByKeywords } from "./keyword-category-rules";
import { formatPriorityLabel } from "./format-labels";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";

interface ProjectOption {
  id: string;
  key: string;
  name: string;
  status: "ACTIVE" | "ARCHIVED";
}

interface MemberOption {
  userId: string;
  name: string;
}

interface CreateIssueModalProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string;
  projects: ProjectOption[];
  defaultProjectId?: string | null;
  onClose: () => void;
  onCreated: () => void;
}

export function CreateIssueModal({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  projects,
  defaultProjectId,
  onClose,
  onCreated,
}: CreateIssueModalProps) {
  const activeProjects = projects.filter((p) => p.status === "ACTIVE");
  const [projectId, setProjectId] = useState(
    defaultProjectId && activeProjects.some((p) => p.id === defaultProjectId)
      ? defaultProjectId
      : (activeProjects[0]?.id ?? ""),
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<IssuePriority>("MEDIUM");
  const [category, setCategory] = useState<IssueCategory | "">("");
  const [assigneeId, setAssigneeId] = useState("");
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [reproLoading, setReproLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${apiBaseUrl}/api/v1/workspaces/${workspaceId}/members`, {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((body) => {
        if (active && body?.success && Array.isArray(body.data?.items)) {
          setMembers(body.data.items);
        }
      })
      .catch(() => {
        // Ignore transient member load error
      });
    return () => {
      active = false;
    };
  }, [apiBaseUrl, workspaceId]);

  const requestClose = () => {
    if (
      (title.trim() || description.trim()) &&
      !window.confirm("Discard unsaved issue?")
    ) {
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (
          (title.trim() || description.trim()) &&
          !window.confirm("Discard unsaved issue?")
        ) {
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [description, onClose, title]);

  async function handleGenerateRepro() {
    if (!projectId || !title.trim()) {
      setError("Select a project and enter a title first.");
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
        setError(body.error?.message || body.message || "Failed to generate draft.");
        return;
      }
      if (
        description.trim() &&
        !window.confirm("Replace existing description with generated draft?")
      ) {
        return;
      }
      setDescription(body.data.draft);
    } catch {
      setError("Network error while generating reproduction steps.");
    } finally {
      setReproLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!projectId || !category) {
      setError("Project and category are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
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
            type: "BUG",
            category,
            priority,
            severity: "MAJOR",
            ...(assigneeId ? { assigneeId } : {}),
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || "Failed to create issue.");
        return;
      }
      onCreated();
      onClose();
    } catch {
      setError("Network error while creating issue.");
    } finally {
      setSubmitting(false);
    }
  }

  const suggestedCategory = suggestCategoryByKeywords(title);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-issue-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(2, 6, 23, 0.75)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "620px",
          maxHeight: "95vh",
          overflowY: "auto",
          background: "#0b1120",
          border: "1px solid rgba(148, 163, 184, 0.28)",
          borderRadius: "12px",
          padding: "1.25rem",
        }}
      >
        <h3 id="create-issue-modal-title" style={{ margin: "0 0 1rem" }}>
          Create Issue
        </h3>
        {error && (
          <div className={styles.errorBanner} role="alert">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.9rem" }}>
          <label className={ui.field}>
            <span className={ui.label}>Project *</span>
            <select
              className={ui.select}
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} — {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className={ui.field}>
            <span className={ui.label}>Title *</span>
            <input
              className={ui.input}
              type="text"
              required
              autoFocus
              maxLength={200}
              placeholder="Short summary of the issue"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            {suggestedCategory && (
              <span className={styles.muted} style={{ fontSize: "0.78rem" }}>
                Suggested by keyword rules: {suggestedCategory}
              </span>
            )}
          </label>

          <div className={ui.field}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <span className={ui.label}>Description</span>
              <button
                type="button"
                className={`${ui.button} ${ui.secondaryButton}`}
                style={{ minHeight: "34px", padding: "4px 10px" }}
                disabled={reproLoading}
                onClick={() => void handleGenerateRepro()}
              >
                {reproLoading ? "Generating..." : "Generate repro steps"}
              </button>
            </div>
            <textarea
              className={ui.textarea}
              rows={4}
              maxLength={5000}
              placeholder="Plain text details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "0.75rem",
            }}
          >
            <label className={ui.field}>
              <span className={ui.label}>Priority</span>
              <select
                className={ui.select}
                value={priority}
                onChange={(e) => setPriority(e.target.value as IssuePriority)}
              >
                {ISSUE_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {formatPriorityLabel(p)}
                  </option>
                ))}
              </select>
            </label>

            <label className={ui.field}>
              <span className={ui.label}>Category *</span>
              <select
                className={ui.select}
                required
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory | "")}
              >
                <option value="">Select category...</option>
                {ISSUE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className={ui.field}>
              <span className={ui.label}>Assignee</span>
              <select
                className={ui.select}
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: "0.75rem",
              marginTop: "0.5rem",
            }}
          >
            <button
              type="button"
              className={`${ui.button} ${ui.secondaryButton}`}
              onClick={requestClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`${ui.button} ${ui.primaryButton}`}
              disabled={submitting}
            >
              {submitting ? "Creating..." : "Create Issue"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
