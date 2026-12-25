"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";

interface NotificationItem {
  id: string;
  workspaceId: string;
  projectId: string;
  issueId: string;
  type: "COMMENT" | "MENTION";
  actorName: string;
  issueKey: string;
  readAt: string | null;
  createdAt: string;
}

interface InboxInviteItem {
  id: string;
  workspaceId: string;
  workspaceName: string;
  role: string;
  expiresAt: string;
}

interface InboxPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string | null;
  onMembershipChanged: () => void;
  onUnreadCountChange?: (count: number) => void;
  onInboxCountChange?: (count: number) => void;
  onOpenIssue?: (projectId: string) => void;
}

export function InboxPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  onMembershipChanged,
  onUnreadCountChange,
  onInboxCountChange,
  onOpenIssue,
}: InboxPanelProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [invites, setInvites] = useState<InboxInviteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const invPromise = fetch(`${apiBaseUrl}/api/v1/invitations/inbox`, {
        credentials: "include",
      });
      const notifPromise = workspaceId
        ? fetch(
            `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications?limit=25`,
            { credentials: "include" },
          )
        : Promise.resolve(null);

      const [notifRes, invRes] = await Promise.all([notifPromise, invPromise]);
      if (notifRes) {
        const notifBody = await notifRes.json();
        if (!notifRes.ok || !notifBody.success) {
          setError(notifBody.message || "Failed to load notifications.");
        } else {
          setNotifications(notifBody.data.items);
          onUnreadCountChange?.(notifBody.data.unreadCount);
        }
      } else {
        setNotifications([]);
        onUnreadCountChange?.(0);
      }
      const invBody = await invRes.json();
      if (!invRes.ok || !invBody.success) {
        setError(
          (prev) => prev ?? (invBody.message || "Failed to load invitations."),
        );
      } else {
        setInvites(invBody.data.items);
        onInboxCountChange?.(invBody.data.items.length);
      }
    } catch {
      setError("Network error while loading inbox.");
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, onInboxCountChange, onUnreadCountChange, workspaceId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function markRead(id: string) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications/${id}/read`,
        {
          method: "PATCH",
          credentials: "include",
          headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
        },
      );
      if (!res.ok) {
        const body = await res.json();
        setError(body.message || "Failed to mark notification as read.");
        return;
      }
      await loadAll();
    } catch {
      setError("Network error while updating notification.");
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications/read-all`,
        {
          method: "POST",
          credentials: "include",
          headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
        },
      );
      if (!res.ok) {
        const body = await res.json();
        setError(body.message || "Failed to mark all notifications as read.");
        return;
      }
      await loadAll();
    } catch {
      setError("Network error while updating notifications.");
    } finally {
      setBusy(false);
    }
  }

  async function respondInvite(inviteId: string, action: "accept" | "decline") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/invitations/${inviteId}/${action}`,
        {
          method: "POST",
          credentials: "include",
          headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || `Failed to ${action} invitation.`);
        return;
      }
      await loadAll();
      if (action === "accept") {
        onMembershipChanged();
      }
    } catch {
      setError(`Network error while trying to ${action} invitation.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Inbox">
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
          <h3 style={{ margin: 0 }}>Inbox</h3>
          <p className={styles.muted} style={{ margin: "0.2rem 0 0" }}>
            Stay up to date with notifications and workspace invitations.
          </p>
        </div>
        {notifications.some((n) => !n.readAt) && (
          <button
            type="button"
            className={`${ui.button} ${ui.secondaryButton}`}
            disabled={busy}
            onClick={() => void markAllRead()}
          >
            Mark all as read
          </button>
        )}
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <p className={styles.muted}>Loading inbox...</p>
      ) : (
        <div style={{ display: "grid", gap: "1.25rem" }}>
          <div>
            <h4 style={{ margin: "0 0 0.5rem" }}>Workspace Invitations</h4>
            {invites.length === 0 ? (
              <div className={ui.emptyState}>
                <p style={{ margin: 0 }}>No pending invitations</p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      padding: "0.75rem 1rem",
                      border: "1px solid var(--border, #2a2f3a)",
                      borderRadius: "8px",
                    }}
                  >
                    <div>
                      <strong>{inv.workspaceName}</strong> · Role: {inv.role}
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button
                        type="button"
                        className={`${ui.button} ${ui.primaryButton}`}
                        disabled={busy}
                        onClick={() => void respondInvite(inv.id, "accept")}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className={`${ui.button} ${ui.secondaryButton}`}
                        disabled={busy}
                        onClick={() => void respondInvite(inv.id, "decline")}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 style={{ margin: "0 0 0.5rem" }}>Notifications</h4>
            {notifications.length === 0 ? (
              <div className={ui.emptyState}>
                <p style={{ margin: 0 }}>No notifications yet</p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      padding: "0.75rem 1rem",
                      border: "1px solid var(--border, #2a2f3a)",
                      borderRadius: "8px",
                      opacity: n.readAt ? 0.72 : 1,
                    }}
                  >
                    <div>
                      <strong>{n.actorName}</strong>{" "}
                      {n.type === "MENTION" ? "mentioned you on" : "commented on"}{" "}
                      <strong>{n.issueKey}</strong>
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      {!n.readAt && (
                        <button
                          type="button"
                          className={`${ui.button} ${ui.secondaryButton}`}
                          disabled={busy}
                          onClick={() => void markRead(n.id)}
                        >
                          Mark as read
                        </button>
                      )}
                      {onOpenIssue && (
                        <button
                          type="button"
                          className={`${ui.button} ${ui.primaryButton}`}
                          onClick={() => onOpenIssue(n.projectId)}
                        >
                          Open Issue
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
