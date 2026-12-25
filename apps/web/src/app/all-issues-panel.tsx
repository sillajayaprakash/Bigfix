"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";
import { formatPriorityLabel, formatStatusLabel } from "./format-labels";

interface WorkspaceIssueItem {
  id: string;
  projectId: string;
  issueKey: string;
  title: string;
  status: string;
  priority: string;
  assigneeName?: string | null;
}

interface AllIssuesPanelProps {
  apiBaseUrl: string;
  workspaceId: string | null;
  initialSearch?: string;
  onOpenProject?: (projectId: string) => void;
}

export function AllIssuesPanel({
  apiBaseUrl,
  workspaceId,
  initialSearch = "",
  onOpenProject,
}: AllIssuesPanelProps) {
  const [issues, setIssues] = useState<WorkspaceIssueItem[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(initialSearch);
    setPage(1);
  }, [initialSearch]);

  const loadIssues = useCallback(async () => {
    if (!workspaceId) {
      setIssues([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (search.trim()) {
        params.set("q", search.trim());
      }
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/issues?${params.toString()}`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to load workspace issues.");
        return;
      }
      setIssues(body.data.items);
      setTotalPages(body.data.pagination?.totalPages ?? 0);
    } catch {
      setError("Network error while loading workspace issues.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, page, search, workspaceId]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  if (!workspaceId) {
    return (
      <section className={ui.emptyState} aria-label="All Issues">
        <p style={{ margin: 0 }}>
          No workspace selected. Create a workspace or accept an invitation to
          view issues.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.panel} aria-label="All Issues">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "0.75rem",
          flexWrap: "wrap",
          marginBottom: "1rem",
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>All Issues</h3>
          <p className={styles.muted} style={{ margin: "0.2rem 0 0" }}>
            Browse and search issues across all active projects in this workspace.
          </p>
        </div>
        <input
          className={ui.input}
          style={{ maxWidth: "260px" }}
          type="search"
          aria-label="Search workspace issues"
          placeholder="Search key or title..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className={styles.muted}>Loading workspace issues...</p>
      ) : issues.length === 0 ? (
        <div className={ui.emptyState}>
          <p style={{ margin: 0 }}>No issues found in this workspace</p>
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
              onClick={() => onOpenProject?.(item.projectId)}
              style={{ border: "1px solid var(--border, #2a2f3a)" }}
            >
              <strong>{item.issueKey}</strong>
              <span style={{ fontWeight: 500 }}>{item.title}</span>
              <span className={ui.statusBadge}>{formatStatusLabel(item.status)}</span>
              <span className={ui.statusBadge}>{formatPriorityLabel(item.priority)}</span>
              <span className={styles.muted} style={{ fontSize: "0.8rem" }}>
                {item.assigneeName ?? "Unassigned"}
              </span>
            </button>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            gap: "0.5rem",
            alignItems: "center",
            marginTop: "0.75rem",
          }}
        >
          <button
            type="button"
            className={`${ui.button} ${ui.secondaryButton}`}
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className={styles.muted} style={{ fontSize: "0.85rem" }}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className={`${ui.button} ${ui.secondaryButton}`}
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
