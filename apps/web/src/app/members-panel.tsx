"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ASSIGNABLE_ROLES,
  INVITABLE_ROLES,
  type AssignableRole,
  type InvitableRole,
} from "@bugtrack/contracts";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";
import { formatRoleLabel } from "./format-labels";

interface MemberRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: AssignableRole;
  joinedAt: string;
}

interface PendingInviteRecord {
  id: string;
  workspaceId: string;
  email: string;
  role: InvitableRole;
  status: string;
  expiresAt: string;
}

interface InboxInviteRecord {
  id: string;
  workspaceId: string;
  workspaceName: string;
  role: InvitableRole;
  expiresAt: string;
}

interface MembersPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  workspaceId: string | null;
  currentUserId: string;
  isAdmin: boolean;
  onMembershipChanged: () => void;
  onInboxCountChange?: (count: number) => void;
  view?: "members" | "invitations";
}

export function MembersPanel({
  apiBaseUrl,
  csrfToken,
  workspaceId,
  currentUserId,
  isAdmin,
  onMembershipChanged,
  onInboxCountChange,
  view = "members",
}: MembersPanelProps) {
  const [inbox, setInbox] = useState<InboxInviteRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInviteRecord[]>(
    [],
  );
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<InvitableRole>("DEVELOPER");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadInbox = useCallback(async () => {
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/invitations/inbox`, {
        credentials: "include",
      });
      const body = await res.json();
      if (res.ok && body.success) {
        setInbox(body.data.items);
        onInboxCountChange?.(body.data.items.length);
      }
    } catch {
      // Ignore transient inbox load error
    }
  }, [apiBaseUrl, onInboxCountChange]);

  const loadWorkspaceMembers = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/members`,
        { credentials: "include" },
      );
      const body = await res.json();
      if (res.ok && body.success) {
        setMembers(body.data.items);
      }
      if (isAdmin) {
        const invRes = await fetch(
          `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/invitations`,
          { credentials: "include" },
        );
        const invBody = await invRes.json();
        if (invRes.ok && invBody.success) {
          setPendingInvites(invBody.data.items);
        }
      } else {
        setPendingInvites([]);
      }
    } catch {
      // Ignore transient member load error
    }
  }, [apiBaseUrl, workspaceId, isAdmin]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    void loadWorkspaceMembers();
  }, [loadWorkspaceMembers]);

  async function handleInvite(event: FormEvent) {
    event.preventDefault();
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/invitations`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to send invitation.");
        return;
      }
      setInviteEmail("");
      setNotice(
        body.data.emailSent
          ? "Invitation created and sent via local Mailpit."
          : "Invitation was saved, but the email was not sent.",
      );
      await loadWorkspaceMembers();
    } catch {
      setError("Network error while sending invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInboxAction(
    invitationId: string,
    action: "accept" | "decline",
  ) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/invitations/${invitationId}/${action}`,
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
        setError(body.message || `Failed to ${action} invitation.`);
        return;
      }
      await loadInbox();
      if (action === "accept") {
        onMembershipChanged();
      }
    } catch {
      setError(`Network error while trying to ${action} invitation.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleResend(invitationId: string) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/resend`,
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
        setError(body.message || "Failed to resend invitation.");
        return;
      }
      setNotice(
        body.data.emailSent
          ? "Invitation email resent via local Mailpit."
          : "Invitation was saved, but the email was not sent.",
      );
    } catch {
      setError("Network error while resending invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(invitationId: string) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/revoke`,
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
        setError(body.message || "Failed to revoke invitation.");
        return;
      }
      await loadWorkspaceMembers();
    } catch {
      setError("Network error while revoking invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(memberId: string, role: AssignableRole) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/members/${memberId}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          },
          body: JSON.stringify({ role }),
        },
      );
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to update role.");
        return;
      }
      await loadWorkspaceMembers();
      onMembershipChanged();
    } catch {
      setError("Network error while updating role.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveOrLeave(memberId: string, isSelf: boolean) {
    if (!workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBaseUrl}/api/v1/workspaces/${workspaceId}/members/${memberId}`,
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
        setError(
          body.message ||
            (isSelf ? "Failed to leave workspace." : "Failed to remove member."),
        );
        return;
      }
      if (isSelf) {
        onMembershipChanged();
      } else {
        await loadWorkspaceMembers();
      }
    } catch {
      setError("Network error while updating membership.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} style={{ marginTop: "1.5rem" }}>
      <div style={{ marginBottom: "1rem" }}>
        <h3 style={{ margin: 0 }}>
          {view === "invitations" ? "Invitations" : "Members"}
        </h3>
        <p className={styles.muted} style={{ margin: "0.2rem 0 0" }}>
          {view === "invitations"
            ? "Accept or decline pending workspace invitations."
            : "Invite teammates and manage workspace roles."}
        </p>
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

      {view === "invitations" && inbox.length === 0 && (!isAdmin || pendingInvites.length === 0) && (
        <div className={ui.emptyState}>
          <p style={{ margin: 0 }}>No pending invitations</p>
        </div>
      )}

      {view === "invitations" && inbox.length > 0 && (
        <div style={{ marginBottom: "1.25rem" }}>
          <h4 style={{ margin: "0 0 0.5rem" }}>Your Pending Invitations</h4>
          <div style={{ display: "grid", gap: "0.5rem" }}>
            {inbox.map((inv) => (
              <div
                key={inv.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                  padding: "0.6rem 0.8rem",
                  border: "1px solid var(--border, #2a2f3a)",
                  borderRadius: "8px",
                }}
              >
                <div>
                  <strong>{inv.workspaceName}</strong> — Role: {inv.role}
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={busy}
                    onClick={() => void handleInboxAction(inv.id, "accept")}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={busy}
                    onClick={() => void handleInboxAction(inv.id, "decline")}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {workspaceId && (
        <>
          {view === "members" && isAdmin && (
            <form
              onSubmit={handleInvite}
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.75rem",
                marginBottom: "1rem",
                alignItems: "flex-end",
              }}
            >
              <label className={ui.field} style={{ flex: "1 1 220px" }}>
                <span className={ui.label}>Invite by email</span>
                <input
                  className={ui.input}
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@example.com"
                />
              </label>
              <label className={ui.field} style={{ flex: "0 1 180px" }}>
                <span className={ui.label}>Role</span>
                <select
                  className={ui.select}
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as InvitableRole)
                  }
                >
                  {INVITABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {formatRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className={`${ui.button} ${ui.primaryButton}`}
                disabled={busy}
              >
                Send invite
              </button>
            </form>
          )}

          {view === "invitations" && isAdmin && pendingInvites.length > 0 && (
            <div style={{ marginBottom: "1rem" }}>
              <h4 style={{ margin: "0 0 0.5rem" }}>Pending Invitations</h4>
              <div style={{ display: "grid", gap: "0.4rem" }}>
                {pendingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.5rem 0.75rem",
                      border: "1px solid var(--border, #2a2f3a)",
                      borderRadius: "6px",
                    }}
                  >
                    <span>
                      {inv.email} ({inv.role})
                    </span>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={busy}
                        onClick={() => void handleResend(inv.id)}
                      >
                        Resend
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={busy}
                        onClick={() => void handleRevoke(inv.id)}
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {view === "members" && (
            <>
              <h4 style={{ margin: "0 0 0.5rem" }}>Workspace Members</h4>
          <div style={{ display: "grid", gap: "0.5rem" }}>
            {members.map((m) => {
              const isSelf = m.userId === currentUserId;
              return (
                <div
                  key={m.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid var(--border, #2a2f3a)",
                    borderRadius: "8px",
                  }}
                >
                  <div>
                    <strong>{m.name}</strong>{" "}
                    <span className={styles.muted}>({m.email})</span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "0.5rem",
                      alignItems: "center",
                    }}
                  >
                    {isAdmin ? (
                      <select
                        aria-label={`Role for ${m.email}`}
                        className={ui.select}
                        style={{ width: "auto", minWidth: "150px" }}
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void handleRoleChange(
                            m.id,
                            e.target.value as AssignableRole,
                          )
                        }
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {formatRoleLabel(r)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={styles.badge}>
                        {formatRoleLabel(m.role)}
                      </span>
                    )}
                    {(isAdmin || isSelf) && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={busy}
                        onClick={() => void handleRemoveOrLeave(m.id, isSelf)}
                      >
                        {isSelf ? "Leave" : "Remove"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
