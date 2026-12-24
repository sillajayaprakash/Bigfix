"use client";

import { useState, type FormEvent } from "react";
import styles from "./workspace-dashboard.module.css";

interface ResetPasswordPanelProps {
  apiBaseUrl: string;
  resetToken: string | null;
  showForgot: boolean;
  onToggleForgot: () => void;
  onBackToSignIn: () => void;
  onRequestNewLink: () => void;
  onResetSuccess: (message: string) => void;
}

export function ResetPasswordPanel({
  apiBaseUrl,
  resetToken,
  showForgot,
  onToggleForgot,
  onBackToSignIn,
  onRequestNewLink,
  onResetSuccess,
}: ResetPasswordPanelProps) {
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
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
      setNewPassword("");
      setConfirmPassword("");
      onResetSuccess("Password reset succeeded. You can now sign in.");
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
        <>
          <p className="intro-copy">
            Choose a new password with at least 12 characters.
          </p>
          <form className="auth-form" onSubmit={handleReset}>
            <label>
              New password
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={12}
                maxLength={128}
                placeholder="New password (min 12 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label>
              Confirm new password
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={12}
                maxLength={128}
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.secondaryButton}
              style={{ alignSelf: "flex-start" }}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? "Hide password" : "Show password"}
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Please wait…" : "Reset password"}
            </button>
          </form>
          <p className="mode-switch">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNewPassword("");
                setConfirmPassword("");
                onBackToSignIn();
              }}
            >
              Back to sign in
            </button>
            {error && (
              <>
                {" · "}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNewPassword("");
                    setConfirmPassword("");
                    onRequestNewLink();
                  }}
                >
                  Request a new reset link
                </button>
              </>
            )}
          </p>
        </>
      ) : (
        <>
          <p className="mode-switch" style={{ marginTop: "0.75rem" }}>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMessage(null);
                onToggleForgot();
              }}
            >
              {showForgot ? "Hide forgot password" : "Forgot password?"}
            </button>
          </p>
          {showForgot && (
            <form
              className="auth-form"
              onSubmit={handleForgot}
              style={{ marginTop: "0.75rem" }}
            >
              <label>
                Email
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <button type="submit" className="primary-button" disabled={busy}>
                {busy ? "Please wait…" : "Send reset link"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
