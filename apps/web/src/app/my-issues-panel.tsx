"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";
import { formatPriorityLabel, formatStatusLabel } from "./format-labels";

interface MyIssueItem {
  id: string;
  projectId: string;
  issueKey: string;
  title: string;
  status: string;
  priority: string;
  assigneeName?: string | null;
}

interface MyIssuesPanelProps {
  apiBaseUrl: string;
  workspaceId: string | null;
  onOpenProject?: (projectId: string) => void;
}

export function MyIssuesPanel({
  apiBaseUrl,
  workspaceId,
  onOpenProject,
}: MyIssuesPanelProps) {
  const [issues, setIssues] = useState<MyIssueItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMyIssues = useCallback(async () => {
    if (!workspaceId) {
      setIssues([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        assigneeId: "me",
        limit: "100",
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
        setError(body.message || "Failed to load assigned issues.");
        return;
      }
      setIssues(body.data.items);
    } catch {
      setError("Network error while loading assigned issues.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, search, workspaceId]);

  useEffect(() => {
    void loadMyIssues();
  }, [loadMyIssues]);

  if (!workspaceId) {
    return (
      <section className={ui.emptyState} aria-label="My Issues">
        <p style={{ margin: 0 }}>
          No workspace selected. Create a workspace or accept an invitation to
          view your assigned issues.
        </p>
      </section>
    );
  }

  const totalAssigned = issues.length;
  const inProgressCount = issues.filter(
    (i) => i.status === "IN_PROGRESS",
  ).length;
  const completedCount = issues.filter((i) => i.status === "DONE").length;

  return (
    <section className={styles.panel} aria-label="My Issues">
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
          <h3 style={{ margin: 0 }}>My Issues</h3>
          <p className={styles.muted} style={{ margin: "0.2rem 0 0" }}>
            Issues currently assigned to you across this workspace.
          </p>
        </div>
        <input
          className={ui.input}
          style={{ maxWidth: "240px" }}
          type="search"
          aria-label="Search my issues"
          placeholder="Search key or title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <div
          style={{
            padding: "0.75rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
          }}
        >
          <div className={styles.muted}>Total assigned</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700 }}>
            {totalAssigned}
          </div>
        </div>
        <div
          style={{
            padding: "0.75rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
          }}
        >
          <div className={styles.muted}>In progress</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700 }}>
            {inProgressCount}
          </div>
        </div>
        <div
          style={{
            padding: "0.75rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
          }}
        >
          <div className={styles.muted}>Completed</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700 }}>
            {completedCount}
          </div>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className={styles.muted}>Loading assigned issues...</p>
      ) : issues.length === 0 ? (
        <div className={ui.emptyState}>
          <p style={{ margin: 0 }}>No issues assigned to you yet</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "0.4rem" }}>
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
    </section>
  );
}
