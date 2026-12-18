import { FormEvent, useState } from "react";

import { login, register, setStoredToken, type User } from "../api/client";
import { BrandMark } from "./BrandMark";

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
          <BrandMark large />
          <p className="muted-copy">
            Keep unreleased demos in one place, play them back and send private links for review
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
                <span>Artist name</span>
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
                ? mode === "login" ? "Signing in" : "Creating account"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
