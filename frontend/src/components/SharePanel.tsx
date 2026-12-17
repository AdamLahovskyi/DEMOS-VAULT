import { FormEvent, useCallback, useEffect, useState } from "react";

import {
  createShareLink,
  deleteShareLink,
  getProjectActivity,
  listShareLinks,
  setShareLinkActive,
  type ListenActivityItem,
  type ShareLinkSummary,
} from "../api/client";

interface SharePanelProps {
  projectId: string;
  onShareStateChanged: () => void;
}

export function SharePanel({ projectId, onShareStateChanged }: SharePanelProps) {
  const [links, setLinks] = useState<ShareLinkSummary[]>([]);
  const [activity, setActivity] = useState<ListenActivityItem[]>([]);
  const [label, setLabel] = useState("");
  const [latestUrl, setLatestUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSharingData = useCallback(async () => {
    try {
      const [linkRows, activityRows] = await Promise.all([
        listShareLinks(projectId),
        getProjectActivity(projectId),
      ]);
      setLinks(linkRows);
      setActivity(activityRows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load sharing data");
    }
  }, [projectId]);

  useEffect(() => {
    setLatestUrl(null);
    void loadSharingData();
  }, [loadSharingData]);

  async function handleCreateLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCopied(false);
    try {
      const created = await createShareLink(projectId, {
        label: label.trim() || undefined,
      });
      setLabel("");
      setLatestUrl(`${window.location.origin}${created.share_url}`);
      await loadSharingData();
      onShareStateChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create share link");
    }
  }

  async function handleCopy() {
    if (!latestUrl) return;
    try {
      await navigator.clipboard.writeText(latestUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function handleToggle(link: ShareLinkSummary) {
    setError(null);
    try {
      await setShareLinkActive(link.id, !link.is_active);
      await loadSharingData();
      onShareStateChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not update share link");
    }
  }

  async function handleDelete(linkId: string) {
    setError(null);
    try {
      await deleteShareLink(linkId);
      await loadSharingData();
      onShareStateChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete share link");
    }
  }

  return (
    <div className="share-grid">
      <section className="vault-card">
        <h3>Share Links</h3>
        <p className="share-help">
          Create a private review link to send to collaborators without sharing audio files directly.
        </p>

        {error && <p className="form-error">{error}</p>}

        <form className="inline-form" onSubmit={handleCreateLink}>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Recipient / label (e.g. Mix engineer)"
            maxLength={120}
          />
          <button type="submit" className="primary-btn">
            Generate link
          </button>
        </form>

        {latestUrl && (
          <div className="created-link-box">
            <span className="muted-tag">Copy now (token is hashed in storage):</span>
            <div className="created-link-row">
              <input type="text" readOnly value={latestUrl} />
              <button type="button" className="secondary-btn" onClick={() => void handleCopy()}>
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
        )}

        {links.length === 0 ? (
          <p className="empty-hint" style={{ marginTop: "0.75rem" }}>
            No share links generated yet.
          </p>
        ) : (
          <ul className="track-list" style={{ marginTop: "0.75rem" }}>
            {links.map((link) => (
              <li key={link.id} className="track-row">
                <div>
                  <strong>{link.label || "Untitled link"}</strong>
                  <div className="muted-tag">
                    {link.is_active ? "Active" : "Revoked"} ·{" "}
                    {new Date(link.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="track-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void handleToggle(link)}
                  >
                    {link.is_active ? "Revoke" : "Restore"}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete share link"
                    onClick={() => void handleDelete(link.id)}
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="vault-card">
        <div className="project-card-top">
          <h3>Listener Activity</h3>
          <button type="button" className="secondary-btn" onClick={() => void loadSharingData()}>
            Refresh
          </button>
        </div>
        {activity.length === 0 ? (
          <p className="empty-hint" style={{ marginTop: "0.5rem" }}>
            No listens recorded on shared links yet.
          </p>
        ) : (
          <ul className="track-list" style={{ marginTop: "0.5rem" }}>
            {activity.map((entry) => (
              <li key={entry.id} className="track-row">
                <div>
                  <strong>{entry.listener_display}</strong>
                  <div className="muted-tag">
                    played &ldquo;{entry.track_title}&rdquo;
                    {entry.share_link_label ? ` via ${entry.share_link_label}` : ""}
                  </div>
                </div>
                <span className="muted-tag">
                  {new Date(entry.played_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
