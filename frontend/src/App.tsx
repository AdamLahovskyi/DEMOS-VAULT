import { useEffect, useState } from "react";

interface HealthPayload {
  status: string;
  service: string;
  environment: string;
}

export function App() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/health")
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json() as Promise<HealthPayload>;
      })
      .then(setHealth)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Unable to reach API");
      });
  }, []);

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

        <div className="status-pill" data-online={Boolean(health)}>
          <span className="status-dot" />
          {health ? `API ${health.status} (${health.environment})` : error ? `API offline (${error})` : "Checking API..."}
        </div>
      </header>

      <section className="vault-grid">
        <article className="vault-card">
          <h2>1. Private Library</h2>
          <p>Organize work-in-progress tracks into projects and nested folders, private by default.</p>
        </article>
        <article className="vault-card">
          <h2>2. Desktop Drop & Stream</h2>
          <p>Drag-and-drop audio files or folders into S3-compatible private MinIO storage.</p>
        </article>
        <article className="vault-card">
          <h2>3. Share & Listen Activity</h2>
          <p>Generate revocable share links and track who listened to each demo.</p>
        </article>
      </section>
    </main>
  );
}
