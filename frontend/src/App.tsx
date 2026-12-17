import { useEffect, useState } from "react";

import {
  getHealth,
  getMe,
  getStoredToken,
  setStoredToken,
  type HealthPayload,
  type User,
} from "./api/client";
import { AuthForm } from "./components/AuthForm";

export function App() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch((err: unknown) => {
        setApiError(err instanceof Error ? err.message : "Unable to reach API");
      });

    if (!getStoredToken()) {
      setCheckingSession(false);
      return;
    }

    getMe()
      .then(setUser)
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setCheckingSession(false));
  }, []);

  function handleSignOut() {
    setStoredToken(null);
    setUser(null);
  }

  return (
    <main className="vault-shell">
      <header className="vault-header">
        <div>
          <span className="vault-badge">PRIVATE MUSIC WORKSPACE</span>
          <h1>DEMOS VAULT</h1>
          <p className="vault-subtitle">
            Self-hosted workspace for demos, beats, project folders, and private collaborator links.
          </p>
        </div>

        <div className="header-actions">
          <div className="status-pill" data-online={Boolean(health)}>
            <span className="status-dot" />
            {health
              ? `API ${health.status} (${health.environment})`
              : apiError
                ? `API offline (${apiError})`
                : "Checking API..."}
          </div>
          {user && (
            <button type="button" className="secondary-btn" onClick={handleSignOut}>
              Sign out
            </button>
          )}
        </div>
      </header>

      {checkingSession ? (
        <section className="vault-card">
          <p>Restoring your session...</p>
        </section>
      ) : user ? (
        <section className="vault-grid">
          <article className="vault-card">
            <h2>Signed in as {user.display_name}</h2>
            <p>{user.email} — your private library is isolated and ready for projects & folders.</p>
          </article>
          <article className="vault-card">
            <h2>Projects & Folders (Next)</h2>
            <p>Organize work-in-progress tracks into projects and nested folders.</p>
          </article>
          <article className="vault-card">
            <h2>Desktop Drop & Share Links (Next)</h2>
            <p>Upload audio files directly to private MinIO storage and track collaborator listens.</p>
          </article>
        </section>
      ) : (
        <AuthForm onAuthenticated={setUser} />
      )}
    </main>
  );
}
