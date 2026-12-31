"use client";

import {
  loginSchema,
  registerSchema,
  verifyEmailSchema,
} from "@bugtrack/contracts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import WorkspaceDashboard from "./workspace-dashboard";
import { ResetPasswordPanel } from "./reset-password-panel";

const API_ORIGIN =
  process.env.NEXT_PUBLIC_API_ORIGIN ??
  (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:4000");

interface ApiResponse {
  success: boolean;
  message: string;
  data?: unknown;
  error?: { code?: string };
}

interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  isEmailVerified: boolean;
}

class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function callAuthApi(
  path: string,
  options: {
    method: "GET" | "POST";
    body?: unknown;
    csrfToken?: string;
  },
): Promise<ApiResponse> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (options.csrfToken) {
    headers.set("X-CSRF-Token", options.csrfToken);
  }

  const response = await fetch(`${API_ORIGIN}/api/v1/auth${path}`, {
    method: options.method,
    credentials: "include",
    headers,
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });
  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    if (response.status === 204) {
      return { success: true, message: "Request completed." };
    }
    throw new Error("The API returned an unreadable response.");
  }

  if (!isRecord(responseBody) || typeof responseBody.success !== "boolean") {
    throw new Error("The API returned an invalid response.");
  }
  const result: ApiResponse = {
    success: responseBody.success,
    message:
      typeof responseBody.message === "string"
        ? responseBody.message
        : "Request completed.",
    ...(responseBody.data === undefined ? {} : { data: responseBody.data }),
    ...(isRecord(responseBody.error)
      ? {
          error: {
            ...(typeof responseBody.error.code === "string"
              ? { code: responseBody.error.code }
              : {}),
          },
        }
      : {}),
  };
  if (!response.ok) {
    throw new ApiResponseError(result.message, response.status);
  }
  return result;
}

function getUser(data: unknown): AuthenticatedUser {
  if (
    !isRecord(data) ||
    !isRecord(data.user) ||
    typeof data.user.id !== "string" ||
    typeof data.user.name !== "string" ||
    typeof data.user.email !== "string" ||
    typeof data.user.isEmailVerified !== "boolean"
  ) {
    throw new Error("The API response did not include a valid user.");
  }

  return {
    id: data.user.id,
    name: data.user.name,
    email: data.user.email,
    isEmailVerified: data.user.isEmailVerified,
  };
}

function getCsrfToken(data: unknown): string {
  if (!isRecord(data) || typeof data.csrfToken !== "string") {
    throw new Error("The API response did not include a CSRF token.");
  }
  return data.csrfToken;
}

export default function HomePage() {
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [showForgot, setShowForgot] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const readHash = () => {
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
          setResetSuccessMessage(null);
        }
      }
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);
  const [mode, setMode] = useState<"register" | "login">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const verificationStarted = useRef(false);

  useEffect(() => {
    let active = true;
    const bootstrap = async (): Promise<void> => {
      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const response = await callAuthApi("/me", { method: "GET" });
          if (!active) return;
          setErrorMessage("");
          setUser(getUser(response.data));
          setCsrfToken(getCsrfToken(response.data));
          return;
        } catch (error: unknown) {
          if (!active) return;
          if (error instanceof ApiResponseError) {
            if (error.status !== 401) {
              setErrorMessage(error.message);
            }
            return;
          }
          if (attempt < maxAttempts) {
            setErrorMessage("Waking up the BugTrack server… this can take a moment.");
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          setErrorMessage(
            "Could not reach the BugTrack server. Please refresh or try again in a moment.",
          );
        }
      }
    };

    void bootstrap().finally(() => {
      if (active) {
        setIsInitializing(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    const rawToken = hash.startsWith("#verify=")
      ? hash.slice("#verify=".length)
      : null;
    if (!rawToken || verificationStarted.current) {
      return;
    }
    verificationStarted.current = true;
    const token = decodeURIComponent(rawToken);
    window.history.replaceState(
      {},
      "",
      window.location.pathname + window.location.search,
    );

    const parsed = verifyEmailSchema.safeParse({ token });
    if (!parsed.success) {
      setErrorMessage("This verification link is invalid or has expired.");
      return;
    }

    setIsWorking(true);
    void callAuthApi("/verify-email", {
      method: "POST",
      body: parsed.data,
    })
      .then(() => {
        setMode("login");
        setNotice("Email verified. You can now sign in.");
      })
      .catch((error: unknown) => {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Email verification could not be completed.",
        );
      })
      .finally(() => setIsWorking(false));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawToken = params.get("confirmEmailToken")?.trim() ?? null;
    if (!rawToken) {
      return;
    }
    params.delete("confirmEmailToken");
    const nextSearch = params.toString();
    window.history.replaceState(
      {},
      "",
      window.location.pathname +
        (nextSearch ? `?${nextSearch}` : "") +
        window.location.hash,
    );

    setIsWorking(true);
    void callAuthApi("/confirm-email-change", {
      method: "POST",
      body: { token: rawToken },
    })
      .then(() => {
        setUser(null);
        setMode("login");
        setNotice("Email address updated. You can now sign in with your new email.");
      })
      .catch((error: unknown) => {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Email change confirmation could not be completed.",
        );
      })
      .finally(() => setIsWorking(false));
  }, []);

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");

    const schema = mode === "register" ? registerSchema : loginSchema;
    const input =
      mode === "register" ? { name, email, password } : { email, password };
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Check your input.");
      return;
    }

    setIsWorking(true);
    try {
      const response = await callAuthApi(
        mode === "register" ? "/register" : "/login",
        { method: "POST", body: parsed.data },
      );
      if (mode === "register") {
        const deliveryConfigured =
          isRecord(response.data) &&
          response.data.emailDeliveryConfigured === true;
        setNotice(
          deliveryConfigured
            ? "Registration accepted. If this address is eligible, verification instructions are queued; delivery is not confirmed yet."
            : "Registration accepted, but local email delivery is not configured. You cannot sign in until email verification is available.",
        );
        setMode("login");
        setPassword("");
      } else {
        setUser(getUser(response.data));
        setCsrfToken(getCsrfToken(response.data));
        setPassword("");
        setNotice("");
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "The request could not be completed.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function logout() {
    if (!csrfToken) {
      setErrorMessage(
        "Your session could not be verified. Reload and try again.",
      );
      return;
    }
    setErrorMessage("");
    setNotice("");
    setIsWorking(true);
    try {
      await callAuthApi("/logout", {
        method: "POST",
        csrfToken,
      });
      setUser(null);
      setCsrfToken(null);
      setMode("login");
      setNotice("You have signed out.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Sign out could not be completed.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  if (isInitializing) {
    return (
      <main className="auth-shell" aria-busy="true">
        <section className="auth-card" role="status" aria-label="Loading your BugTrack session">
          <div className="brand-mark" aria-hidden="true">
            B
          </div>
          <div style={{ display: "grid", gap: "0.75rem", marginTop: "1rem" }}>
            <div style={{ height: "1.25rem", width: "60%", borderRadius: "6px", background: "rgba(148, 163, 184, 0.16)" }} />
            <div style={{ height: "2.4rem", width: "100%", borderRadius: "8px", background: "rgba(148, 163, 184, 0.1)" }} />
            <div style={{ height: "2.4rem", width: "100%", borderRadius: "8px", background: "rgba(148, 163, 184, 0.1)" }} />
          </div>
        </section>
      </main>
    );
  }

  if (user && csrfToken) {
    return (
      <WorkspaceDashboard
        user={user}
        csrfToken={csrfToken}
        onLogout={() => void logout()}
        onSessionExpired={() => {
          setUser(null);
          setCsrfToken(null);
          setMode("login");
          setErrorMessage("");
          setNotice("Your session expired. Please sign in again.");
        }}
      />
    );
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="page-title">
        <div className="brand-mark" aria-hidden="true">
          B
        </div>
        <p className="eyebrow">BugTrack</p>
        <h1 id="page-title">
          {user
            ? "You’re signed in"
            : resetToken
              ? "Reset your password"
              : mode === "register"
                ? "Create your account"
                : "Welcome back"}
        </h1>

        {resetToken ? (
          <ResetPasswordPanel
            apiBaseUrl={API_ORIGIN}
            resetToken={resetToken}
            showForgot={false}
            onToggleForgot={() => {}}
            onBackToSignIn={() => {
              setResetToken(null);
              setShowForgot(false);
              setMode("login");
            }}
            onRequestNewLink={() => {
              setResetToken(null);
              setShowForgot(true);
              setMode("login");
            }}
            onResetSuccess={(msg) => {
              setResetToken(null);
              setShowForgot(false);
              setMode("login");
              setResetSuccessMessage(msg);
            }}
          />
        ) : user ? (
          <div className="signed-in-panel">
            <p>
              Signed in as <strong>{user.name}</strong> ({user.email}).
            </p>
            <p className="muted-copy">
              Your session is missing the workspace security token. Sign out and
              sign in again to continue.
            </p>
            <button
              className="primary-button"
              type="button"
              onClick={() => void logout()}
              disabled={isWorking}
            >
              {isWorking ? "Signing out…" : "Sign out"}
            </button>
          </div>
        ) : (
          <>
            {resetSuccessMessage && (
              <p role="status" className="muted-copy">
                {resetSuccessMessage}
              </p>
            )}
            <p className="intro-copy">
              {mode === "register"
                ? "Create an account to get started with BugTrack."
                : "Sign in to your BugTrack account."}
            </p>
            <form
              className="auth-form"
              onSubmit={(event) => void submitForm(event)}
            >
              {mode === "register" && (
                <label>
                  Name
                  <input
                    autoComplete="name"
                    maxLength={100}
                    name="name"
                    onChange={(event) => setName(event.target.value)}
                    required
                    value={name}
                  />
                </label>
              )}
              <label>
                Email
                <input
                  autoComplete="email"
                  maxLength={254}
                  name="email"
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  type="email"
                  value={email}
                />
              </label>
              <label>
                Password
                <input
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  maxLength={128}
                  minLength={mode === "register" ? 12 : 1}
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                {mode === "register" && (
                  <span className="field-hint">
                    Use at least 12 characters.
                  </span>
                )}
              </label>
              {errorMessage && (
                <p className="notice error-notice" role="alert">
                  {errorMessage}
                </p>
              )}
              {notice && (
                <p className="notice" role="status">
                  {notice}
                </p>
              )}
              <button
                className="primary-button"
                type="submit"
                disabled={isWorking}
              >
                {isWorking
                  ? "Please wait…"
                  : mode === "register"
                    ? "Create account"
                    : "Sign in"}
              </button>
            </form>
            {mode === "login" && (
              <ResetPasswordPanel
                apiBaseUrl={API_ORIGIN}
                resetToken={null}
                showForgot={showForgot}
                onToggleForgot={() => setShowForgot((prev) => !prev)}
                onBackToSignIn={() => {
                  setResetToken(null);
                  setShowForgot(false);
                  setMode("login");
                }}
                onRequestNewLink={() => {
                  setResetToken(null);
                  setShowForgot(true);
                  setMode("login");
                }}
                onResetSuccess={(msg) => {
                  setResetToken(null);
                  setShowForgot(false);
                  setMode("login");
                  setResetSuccessMessage(msg);
                }}
              />
            )}
            <p className="mode-switch">
              {mode === "register"
                ? "Already registered?"
                : "Don’t have an account?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setResetToken(null);
                  setMode(mode === "register" ? "login" : "register");
                  setErrorMessage("");
                  setNotice("");
                }}
              >
                {mode === "register" ? "Sign in" : "Create account"}
              </button>
            </p>
          </>
        )}
        {!errorMessage && notice && user && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
      </section>
    </main>
  );
}
