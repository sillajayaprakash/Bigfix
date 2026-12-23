"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./workspace-dashboard.module.css";

interface ResetPasswordPanelProps {
  apiBaseUrl: string;
}

export function ResetPasswordPanel({ apiBaseUrl }: ResetPasswordPanelProps) {
  const [showForgot, setShowForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#reset=")) {
      const token = hash.slice("#reset=".length).trim();
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      if (token) {
        setResetToken(token);
      }
    }
  }, []);

  async function handleForgot(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message || "Request failed.");
        return;
      }
      setMessage(body.message || "If an account exists, a reset link was sent.");
      setEmail("");
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault();
    if (!resetToken) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        setError(body.message || "Failed to reset password.");
        return;
      }
      setResetToken(null);
      setNewPassword("");
      setMessage("Password reset succeeded. You can now sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: "1rem" }}>
      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}
      {message && (
        <p
          role="status"
          style={{
            margin: "0.5rem 0",
            padding: "0.5rem 0.75rem",
            borderRadius: "6px",
            border: "1px solid #22c55e",
            color: "#86efac",
          }}
        >
          {message}
        </p>
      )}

      {resetToken ? (
        <form onSubmit={handleReset} style={{ display: "grid", gap: "0.5rem" }}>
          <h4 style={{ margin: 0 }}>Set New Password</h4>
          <input
            className={styles.input}
            type="password"
            required
            minLength={12}
            placeholder="New password (min 12 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <button type="submit" className={styles.primaryButton} disabled={busy}>
            Reset Password
          </button>
        </form>
      ) : (
        <>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => {
              setError(null);
              setMessage(null);
              setShowForgot((prev) => !prev);
            }}
          >
            {showForgot ? "Hide Forgot Password" : "Forgot password?"}
          </button>
          {showForgot && (
            <form
              onSubmit={handleForgot}
              style={{ display: "grid", gap: "0.5rem", marginTop: "0.5rem" }}
            >
              <input
                className={styles.input}
                type="email"
                required
                placeholder="Your account email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy}
              >
                Send Reset Link
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
