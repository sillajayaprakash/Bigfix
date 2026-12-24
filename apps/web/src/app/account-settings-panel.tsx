"use client";

import { useState, type FormEvent } from "react";
import styles from "./workspace-dashboard.module.css";
import ui from "./ui.module.css";

interface AccountSettingsPanelProps {
  apiBaseUrl: string;
  csrfToken: string | null;
  currentName: string;
  currentEmail: string;
  onUpdated: () => void;
  onDeleted: () => void;
}

export function AccountSettingsPanel({
  apiBaseUrl,
  csrfToken,
  currentName,
  currentEmail,
  onUpdated,
  onDeleted,
}: AccountSettingsPanelProps) {
  const [name, setName] = useState(currentName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleProfile(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/me`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ name }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to update profile.");
        return;
      }
      setNotice("Profile updated.");
      onUpdated();
    } finally {
      setBusy(false);
    }
  }

  async function handlePassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/change-password`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to change password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setNotice(
        body.data.emailSent
          ? "Password changed. Notice sent to your email."
          : "Password changed (email notice unavailable).",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleEmail(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/change-email`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ currentPassword: emailPassword, newEmail }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to request email change.");
        return;
      }
      setEmailPassword("");
      setNewEmail("");
      setNotice("If eligible, a confirmation link was sent to the new email.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/delete-account`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({ currentPassword: deletePassword }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to delete account.");
        return;
      }
      onDeleted();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} style={{ marginTop: "1.5rem" }}>
      <h3 style={{ marginTop: 0 }}>Account Settings</h3>
      <p className={styles.muted}>Signed in as {currentEmail}</p>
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

      <div style={{ display: "grid", gap: "1rem" }}>
        <form
          onSubmit={handleProfile}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "1rem",
            borderRadius: "10px",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            background: "rgba(15, 23, 42, 0.45)",
          }}
        >
          <h4 style={{ margin: 0 }}>Profile</h4>
          <label className={ui.field}>
            <span className={ui.label}>Display name</span>
            <input
              className={ui.input}
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div>
            <button
              type="submit"
              className={`${ui.button} ${ui.primaryButton}`}
              disabled={busy}
            >
              Save Profile
            </button>
          </div>
        </form>

        <form
          onSubmit={handlePassword}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "1rem",
            borderRadius: "10px",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            background: "rgba(15, 23, 42, 0.45)",
          }}
        >
          <h4 style={{ margin: 0 }}>Change Password</h4>
          <label className={ui.field}>
            <span className={ui.label}>Current password</span>
            <input
              className={ui.input}
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>New password (min 12 characters)</span>
            <input
              className={ui.input}
              type="password"
              required
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <div>
            <button
              type="submit"
              className={`${ui.button} ${ui.primaryButton}`}
              disabled={busy}
            >
              Change Password
            </button>
          </div>
        </form>

        <form
          onSubmit={handleEmail}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "1rem",
            borderRadius: "10px",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            background: "rgba(15, 23, 42, 0.45)",
          }}
        >
          <h4 style={{ margin: 0 }}>Change Email</h4>
          <label className={ui.field}>
            <span className={ui.label}>New email address</span>
            <input
              className={ui.input}
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </label>
          <label className={ui.field}>
            <span className={ui.label}>Current password</span>
            <input
              className={ui.input}
              type="password"
              required
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
            />
          </label>
          <div>
            <button
              type="submit"
              className={`${ui.button} ${ui.secondaryButton}`}
              disabled={busy}
            >
              Send Confirmation
            </button>
          </div>
        </form>

        <form
          onSubmit={handleDelete}
          style={{
            display: "grid",
            gap: "0.75rem",
            padding: "1rem",
            borderRadius: "10px",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            background: "rgba(127, 29, 29, 0.12)",
          }}
        >
          <h4 style={{ margin: 0 }}>Deactivate &amp; Anonymize Account</h4>
          <label className={ui.field}>
            <span className={ui.label}>Current password</span>
            <input
              className={ui.input}
              type="password"
              required
              placeholder="Current password to confirm"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </label>
          <div>
            <button
              type="submit"
              className={`${ui.button} ${ui.dangerButton}`}
              disabled={busy}
            >
              Delete Account
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
