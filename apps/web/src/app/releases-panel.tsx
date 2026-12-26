"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";
import { formatReleaseStatusLabel } from "./format-labels";

interface ReleaseItem {
  id: string;
  version: string;
  name: string;
  notes: string;
  status: "DRAFT" | "RELEASED";
  releaseDate: string | null;
  lockVersion: number;
}

interface ReleaseIssueItem {
  id: string;
  issueKey: string;
  title: string;
  status: string;
  priority: string;
}

interface ReleasesPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string | null;
  canManageReleases: boolean;
}

export function ReleasesPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  canManageReleases,
}: ReleasesPanelProps) {
  const [releases, setReleases] = useState<ReleaseItem[]>([]);
  const [selected, setSelected] = useState<ReleaseItem | null>(null);
  const [fixedIssues, setFixedIssues] = useState<ReleaseIssueItem[]>([]);
  const [workspaceIssues, setWorkspaceIssues] = useState<
    { id: string; issueKey: string; title: string }[]
  >([]);
  const [linkIssueId, setLinkIssueId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [version, setVersion] = useState("");
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  const loadReleases = useCallback(async () => {
    if (!workspaceId) {
      setReleases([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases?limit=50`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to load releases.");
        return;
      }
      setReleases(body.data.items);
    } catch {
      setError("Network error while loading releases.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, workspaceId]);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  async function openDetail(releaseId: string) {
    if (!workspaceId) return;
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases/${releaseId}`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to load release details.");
        return;
      }
      setSelected(body.data.release);
      setFixedIssues(body.data.issues);
      if (canManageReleases) {
        const issRes = await fetch(
          `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/issues?limit=100`,
          { credentials: "include" },
        );
        const issBody = await issRes.json();
        if (issRes.ok && issBody.success && Array.isArray(issBody.data?.items)) {
          setWorkspaceIssues(issBody.data.items);
        }
      }
    } catch {
      setError("Network error while loading release details.");
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({ version, name, notes }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || "Failed to create release.");
        return;
      }
      setVersion("");
      setName("");
      setNotes("");
      setShowCreate(false);
      setNotice("Release created.");
      await loadReleases();
    } catch {
      setError("Network error while creating release.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReleaseAction(
    releaseId: string,
    action: "release" | "discard",
  ) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases/${releaseId}/${action}`,
        {
          method: "POST",
          credentials: "include",
          headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.error?.message || body.message || `Failed to ${action} release.`);
        return;
      }
      setSelected(null);
      setNotice(
        action === "release"
          ? "Release marked as released."
          : "Draft release discarded.",
      );
      await loadReleases();
    } catch {
      setError(`Network error while trying to ${action} release.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkIssue(e: FormEvent) {
    e.preventDefault();
    if (!selected || !linkIssueId) return;
    setError(null);
    const res = await fetch(
      `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases/${selected.id}/issues`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ issueId: linkIssueId }),
      },
    );
    const body = await res.json();
    if (!res.ok || !body.success) {
      setError(body.error?.message ?? body.message ?? "Failed to link issue.");
      return;
    }
    setLinkIssueId("");
    await openDetail(selected.id);
  }

  async function handleUnlinkIssue(issueId: string) {
    if (!selected) return;
    setError(null);
    const res = await fetch(
      `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/releases/${selected.id}/issues/${issueId}`,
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
      setError(body.error?.message ?? body.message ?? "Failed to unlink issue.");
      return;
    }
    await openDetail(selected.id);
  }

  if (!workspaceId) {
    return (
      <section className={ui.emptyState} aria-label="Releases">
        <p style={{ margin: 0 }}>
          No workspace selected. Create a workspace or accept an invitation to
          view releases.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.panel} aria-label="Releases">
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
          <h3 style={{ margin: 0 }}>Releases</h3>
          <p className={styles.muted} style={{ margin: "0.2rem 0 0" }}>
            Plan draft releases, link fixed issues, and publish release notes.
          </p>
        </div>
        {canManageReleases && !showCreate && (
          <button
            type="button"
            className={`${ui.button} ${ui.primaryButton}`}
            onClick={() => setShowCreate(true)}
          >
            + New Release
          </button>
        )}
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className={ui.noticeSuccess} role="status" style={{ marginBottom: "0.75rem" }}>
          <span>{notice}</span>
          <button
            type="button"
            className={ui.dismissButton}
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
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
            <span className={ui.label}>Version *</span>
            <input
              className={ui.input}
              type="text"
              required
              maxLength={32}
              placeholder="v1.0.0"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Name *</span>
            <input
              className={ui.input}
              type="text"
              required
              maxLength={120}
              placeholder="Initial Release"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Release notes</span>
            <textarea
              className={ui.textarea}
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              type="submit"
              className={`${ui.button} ${ui.primaryButton}`}
              disabled={busy}
            >
              {busy ? "Creating..." : "Create Release"}
            </button>
            <button
              type="button"
              className={`${ui.button} ${ui.secondaryButton}`}
              onClick={() => setShowCreate(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className={styles.muted}>Loading releases...</p>
      ) : releases.length === 0 ? (
        <div className={ui.emptyState}>
          <p style={{ margin: 0 }}>No releases yet</p>
          {canManageReleases && (
            <button
              type="button"
              className={`${ui.button} ${ui.primaryButton}`}
              onClick={() => setShowCreate(true)}
            >
              + New Release
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: "grid", gap: "0.5rem" }}>
          {releases.map((rel) => (
            <button
              key={rel.id}
              type="button"
              className={ui.issueTableRow}
              onClick={() => void openDetail(rel.id)}
              style={{ border: "1px solid var(--border, #2a2f3a)" }}
            >
              <strong>{rel.version}</strong>
              <span style={{ fontWeight: 500 }}>{rel.name}</span>
              <span className={ui.statusBadge}>
                {formatReleaseStatusLabel(rel.status)}
              </span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div
          style={{
            marginTop: "1rem",
            padding: "1rem",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.5rem",
              flexWrap: "wrap",
            }}
          >
            <h4 style={{ margin: 0 }}>
              {selected.version} — {selected.name}
            </h4>
            {canManageReleases && selected.status === "DRAFT" && (
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className={`${ui.button} ${ui.primaryButton}`}
                  disabled={busy}
                  onClick={() => void handleReleaseAction(selected.id, "release")}
                >
                  Mark Released
                </button>
                <button
                  type="button"
                  className={`${ui.button} ${ui.dangerButton}`}
                  disabled={busy}
                  onClick={() => void handleReleaseAction(selected.id, "discard")}
                >
                  Discard Draft
                </button>
              </div>
            )}
          </div>
          <p style={{ whiteSpace: "pre-wrap" }}>
            {selected.notes || "No release notes."}
          </p>
          <h5 style={{ margin: "0.75rem 0 0.4rem" }}>Fixed Issues</h5>
          {canManageReleases && (
            <form
              onSubmit={(e) => void handleLinkIssue(e)}
              style={{
                display: "flex",
                gap: "0.5rem",
                flexWrap: "wrap",
                marginBottom: "0.6rem",
              }}
            >
              <select
                className={ui.select}
                aria-label="Select issue to link"
                value={linkIssueId}
                onChange={(e) => setLinkIssueId(e.target.value)}
                style={{ maxWidth: "320px" }}
              >
                <option value="">Select issue to link...</option>
                {workspaceIssues
                  .filter((wi) => !fixedIssues.some((fi) => fi.id === wi.id))
                  .map((wi) => (
                    <option key={wi.id} value={wi.id}>
                      {wi.issueKey} — {wi.title}
                    </option>
                  ))}
              </select>
              <button
                type="submit"
                className={`${ui.button} ${ui.primaryButton}`}
                disabled={!linkIssueId}
              >
                Link issue
              </button>
            </form>
          )}
          {fixedIssues.length === 0 ? (
            <p className={styles.muted}>No issues linked to this release.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: "1.25rem", display: "grid", gap: "0.35rem" }}>
              {fixedIssues.map((iss) => (
                <li
                  key={iss.id}
                  style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}
                >
                  <span>
                    <strong>{iss.issueKey}</strong> — {iss.title} ({iss.status})
                  </span>
                  {canManageReleases && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handleUnlinkIssue(iss.id)}
                    >
                      Unlink
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
