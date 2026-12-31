"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import styles from "./workspace-dashboard.module.css";

interface AttachmentRecord {
  id: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  scanStatus: string;
  createdAt: string;
}

interface AttachmentsPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string;
  projectId: string;
  issueId: string;
  canWrite: boolean;
  isReadOnly: boolean;
}

export function AttachmentsPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  projectId,
  issueId,
  canWrite,
  isReadOnly,
}: AttachmentsPanelProps) {
  const [items, setItems] = useState<AttachmentRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAttachments = useCallback(async () => {
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (res.ok && body.success) {
        setItems(body.data.items);
      }
    } catch {
      // Ignore transient load error
    }
  }, [apiBaseUrl, workspaceId, projectId, issueId]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setBusy(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: formData,
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to upload attachment.");
        return;
      }
      await loadAttachments();
    } catch {
      setError("Network error while uploading attachment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(att: AttachmentRecord) {
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments/${att.id}/download`,
        { credentials: "include" },
      );
      if (!res.ok) {
        setError("Failed to download attachment.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = att.originalName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Network error while downloading attachment.");
    }
  }

  async function handleDelete(attachmentId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/attachments/${attachmentId}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.message || "Failed to delete attachment.");
        return;
      }
      await loadAttachments();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: "1rem" }}>
      <h5 style={{ margin: "0 0 0.5rem" }}>Attachments ({items.length})</h5>
      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {canWrite && !isReadOnly && (
        <div style={{ marginBottom: "0.5rem" }}>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.45rem 0.85rem",
              borderRadius: "6px",
              border: "1px solid var(--border, #2a2f3a)",
              background: "rgba(255, 255, 255, 0.04)",
              cursor: busy ? "not-allowed" : "pointer",
              fontSize: "0.85rem",
              fontWeight: 500,
              width: "fit-content",
            }}
          >
            <span>{busy ? "Uploading…" : "Choose file to upload"}</span>
            <input
              type="file"
              aria-label="Upload attachment"
              disabled={busy}
              onChange={(e) => void handleUpload(e)}
              style={{ display: "none" }}
            />
          </label>
          <div className={styles.muted} style={{ fontSize: "0.8rem" }}>
            Allowed: PNG, JPEG, WEBP, PDF, TXT (max 5 MB). Automated virus scanning is not enabled in this demo.
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className={styles.muted}>No attachments.</p>
      ) : (
        <div style={{ display: "grid", gap: "0.4rem" }}>
          {items.map((att) => (
            <div
              key={att.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
                padding: "0.5rem 0.75rem",
                border: "1px solid var(--border, #2a2f3a)",
                borderRadius: "6px",
              }}
            >
              <div>
                <strong>{att.originalName}</strong>{" "}
                <span className={styles.muted} style={{ fontSize: "0.8rem" }}>
                  ({att.mimeType}, {Math.ceil(att.fileSize / 1024)} KB)
                </span>
              </div>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void handleDownload(att)}
                >
                  Download
                </button>
                {canWrite && !isReadOnly && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={busy}
                    onClick={() => void handleDelete(att.id)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
