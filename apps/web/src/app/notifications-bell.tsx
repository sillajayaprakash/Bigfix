"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import styles from "./workspace-dashboard.module.css";

interface NotificationRecord {
  id: string;
  type: "COMMENT" | "MENTION";
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsBellProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string | null;
  onUnreadCountChange?: (count: number) => void;
}

export function NotificationsBell({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  onUnreadCountChange,
}: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  const loadNotifications = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/notifications`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (res.ok && body.success) {
        setItems(body.data.items);
        setUnreadCount(body.data.unreadCount);
        onUnreadCountChange?.(body.data.unreadCount);
      }
    } catch {
      // Ignore transient error
    }
  }, [apiBaseUrl, workspaceId]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!workspaceId) return;
    const socket = io(apiBaseUrl, { withCredentials: true });
    socket.on("connect", () => {
      void loadNotifications();
    });
    socket.on("notification:created", () => {
      void loadNotifications();
    });
    return () => {
      socket.disconnect();
    };
  }, [apiBaseUrl, workspaceId, loadNotifications]);

  async function handleMarkAllRead() {
    if (!workspaceId) return;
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

  if (!workspaceId) return null;

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <button
        type="button"
        className={styles.secondaryButton}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className={styles.badge}>{unreadCount}</span>
        )}
      </button>
      {open && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: "100%",
            marginTop: "0.4rem",
            width: "min(320px, calc(100vw - 2rem))",
            padding: "0.75rem",
            background: "var(--bg-panel, #161922)",
            border: "1px solid var(--border, #2a2f3a)",
            borderRadius: "8px",
            zIndex: 30,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.5rem",
            }}
          >
            <strong>Notifications</strong>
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
          {items.length === 0 ? (
            <p className={styles.muted} style={{ margin: 0 }}>
              No notifications.
            </p>
          ) : (
            <ul
              style={{
                margin: 0,
                paddingLeft: "1rem",
                maxHeight: "240px",
                overflowY: "auto",
              }}
            >
              {items.slice(0, 10).map((n) => (
                <li key={n.id} style={{ marginBottom: "0.35rem" }}>
                  <strong>{n.title}</strong> — {n.message}{" "}
                  {!n.readAt && <span className={styles.badge}>New</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
