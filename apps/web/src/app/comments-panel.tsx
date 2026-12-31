"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { io } from "socket.io-client";
import styles from "./workspace-dashboard.module.css";

interface CommentRecord {
  id: string;
  authorId: string;
  authorName: string;
  content: string | null;
  deleted: boolean;
  editedAt: string | null;
  createdAt: string;
}

interface NotificationRecord {
  id: string;
  type: "COMMENT" | "MENTION";
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

interface MemberOption {
  userId: string;
  name: string;
  email: string;
}

interface CommentsPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string;
  projectId: string;
  issueId: string;
  canWrite: boolean;
  isReadOnly: boolean;
}

export function CommentsPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  projectId,
  issueId,
  canWrite,
  isReadOnly,
}: CommentsPanelProps) {
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [content, setContent] = useState("");
  const [selectedMentions, setSelectedMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (res.ok && body.success) {
        setComments(body.data.items);
      }
    } catch {
      // Ignore transient load error
    }
  }, [apiBaseUrl, workspaceId, projectId, issueId]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (res.ok && body.success) {
        setNotifications(body.data.items);
        setUnreadCount(body.data.unreadCount);
      }
    } catch {
      // Ignore transient load error
    }
  }, [apiBaseUrl, workspaceId]);

  useEffect(() => {
    void loadComments();
    void loadNotifications();
    void (async () => {
      try {
        const res = await fetch(
          `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/members`,
          { credentials: "include" },
        );
        const body = await res.json();
        if (res.ok && body.success) {
          setMembers(body.data.items);
        }
      } catch {
        // Ignore
      }
    })();
  }, [apiBaseUrl, workspaceId, loadComments, loadNotifications]);

  useEffect(() => {
    const socket = io(apiBaseUrl, { withCredentials: true });
    const joinAndSync = () => {
      socket.emit("join", { type: "issue", id: issueId });
      void loadComments();
      void loadNotifications();
    };
    socket.on("connect", joinAndSync);
    socket.on("comment:created", () => void loadComments());
    socket.on("comment:updated", () => void loadComments());
    socket.on("comment:deleted", () => void loadComments());
    socket.on("notification:created", () => void loadNotifications());

    return () => {
      socket.emit("leave", { type: "issue", id: issueId });
      socket.disconnect();
    };
  }, [apiBaseUrl, issueId, loadComments, loadNotifications]);

  async function handlePost(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({
            content,
            mentionedUserIds: selectedMentions,
          }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to post comment.");
        return;
      }
      setContent("");
      setSelectedMentions([]);
      await loadComments();
    } catch {
      setError("Network error while posting comment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(commentId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/projects/${projectId}/issues/${issueId}/comments/${commentId}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
        },
      );
      if (res.ok) {
        await loadComments();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAllRead() {
    await fetch(
      `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications/read-all`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
      },
    );
    await loadNotifications();
  }

  return (
    <div style={{ marginTop: "1rem" }}>
      <h5 style={{ margin: "0 0 0.5rem" }}>Comments</h5>
      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {comments.length === 0 ? (
        <p className={styles.muted}>No comments yet.</p>
      ) : (
        <div style={{ display: "grid", gap: "0.5rem", marginBottom: "0.75rem" }}>
          {comments.map((c, idx) => (
            <div
              key={c.id ?? idx}
              style={{
                padding: "0.6rem",
                border: "1px solid var(--border, #2a2f3a)",
                borderRadius: "6px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.5rem",
                }}
              >
                <strong>{c.authorName}</strong>
                <span className={styles.muted} style={{ fontSize: "0.8rem" }}>
                  {new Date(c.createdAt).toLocaleString()}
                </span>
              </div>
              <p style={{ margin: "0.35rem 0", whiteSpace: "pre-wrap" }}>
                {c.deleted ? "[deleted]" : c.content}
              </p>
              {canWrite && !isReadOnly && !c.deleted && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => void handleDelete(c.id)}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canWrite && !isReadOnly && (
        <form onSubmit={handlePost} style={{ display: "grid", gap: "0.5rem" }}>
          <textarea
            className={styles.input}
            rows={2}
            maxLength={2000}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write a plain-text comment..."
          />
          {members.length > 0 && (
            <label className={styles.fieldLabel}>
              Mention workspace members (optional)
              <div
                className={styles.mentionChips}
                role="group"
                aria-label="Mention workspace members"
              >
                {members.map((m, idx) => {
                  const id = m.userId ?? `${m.email}-${idx}`;
                  const isSelected = selectedMentions.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isSelected}
                      className={
                        isSelected
                          ? `${styles.mentionChip} ${styles.mentionChipSelected}`
                          : styles.mentionChip
                      }
                      onClick={() =>
                        setSelectedMentions((prev) =>
                          prev.includes(id)
                            ? prev.filter((item) => item !== id)
                            : [...prev, id],
                        )
                      }
                    >
                      @{m.name}
                    </button>
                  );
                })}
              </div>
            </label>
          )}
          <div>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={busy}
            >
              Post Comment
            </button>
          </div>
        </form>
      )}

      <div style={{ marginTop: "1rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h5 style={{ margin: 0 }}>Notifications ({unreadCount} unread)</h5>
          {unreadCount > 0 && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => void handleMarkAllRead()}
            >
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className={styles.muted}>No notifications.</p>
        ) : (
          <ul style={{ margin: "0.5rem 0 0", paddingLeft: "1.25rem" }}>
            {notifications.slice(0, 5).map((n, idx) => (
              <li key={n.id ?? `${n.title}-${idx}`} style={{ marginBottom: "0.25rem" }}>
                <strong>{n.title}</strong> — {n.message}{" "}
                {!n.readAt && <span className={styles.badge}>New</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
