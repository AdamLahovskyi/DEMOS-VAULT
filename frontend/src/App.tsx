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
import { LibraryWorkspace } from "./components/LibraryWorkspace";
import { SharedProjectView } from "./components/SharedProjectView";

function getShareTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/share\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function App() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const shareToken = getShareTokenFromPath();

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch((err: unknown) => {
        setApiError(err instanceof Error ? err.message : "Unable to reach API");
      });

    if (shareToken || !getStoredToken()) {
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
  }, [shareToken]);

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
          {!shareToken && user && (
            <button type="button" className="secondary-btn" onClick={handleSignOut}>
              Sign out
            </button>
          )}
        </div>
      </header>

      {shareToken ? (
        <SharedProjectView token={shareToken} />
      ) : checkingSession ? (
        <section className="vault-card">
          <p>Restoring your session...</p>
        </section>
      ) : user ? (
        <LibraryWorkspace user={user} />
      ) : (
        <AuthForm onAuthenticated={setUser} />
      )}
    </main>
  );
}
