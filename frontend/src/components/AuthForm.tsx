import { FormEvent, useState } from "react";

import { login, register, setStoredToken, type User } from "../api/client";

interface AuthFormProps {
  onAuthenticated: (user: User) => void;
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result =
        mode === "login"
          ? await login({ email, password })
          : await register({ email, password, display_name: displayName });

      setStoredToken(result.access_token);
      onAuthenticated(result.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-shell">
        <div className="auth-brand-block">
          <span className="brand-mark large">[demos]</span>
          <p className="muted-copy">
            Private workspace for unreleased tracks, stems, and collaborator review links.
          </p>
        </div>

        <section className="auth-card">
          <div className="segmented-tabs" role="tablist">
            <button
              type="button"
              className={mode === "login" ? "seg-tab active" : "seg-tab"}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              className={mode === "register" ? "seg-tab active" : "seg-tab"}
              onClick={() => {
                setMode("register");
                setError(null);
              }}
            >
              Create account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="field">
                <span>Artist / Producer name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Studio Adam"
                  required
                  maxLength={120}
                />
              </label>
            )}

            <label className="field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                maxLength={320}
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
                required
                minLength={mode === "register" ? 8 : 1}
                maxLength={128}
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <button className="pill-primary-btn full-width" type="submit" disabled={submitting}>
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Enter vault"
                  : "Create private vault"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
