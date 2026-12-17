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
import { LinkIcon, TrashIcon, XIcon } from "./Icons";

interface SharePanelProps {
  projectId: string;
  projectName: string;
  onClose: () => void;
  onShareStateChanged: () => void;
}

export function SharePanel({
  projectId,
  projectName,
  onClose,
  onShareStateChanged,
}: SharePanelProps) {
  const [tab, setTab] = useState<"links" | "activity">("links");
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
    <div className="modal-backdrop" onClick={onClose}>
      <aside className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <span className="eyebrow-label">SHARE PROJECT</span>
            <h3>{projectName}</h3>
          </div>
          <button type="button" className="icon-circle-btn" onClick={onClose} aria-label="Close">
            <XIcon size={16} />
          </button>
        </div>

        <div className="segmented-tabs">
          <button
            type="button"
            className={tab === "links" ? "seg-tab active" : "seg-tab"}
            onClick={() => setTab("links")}
          >
            Share links ({links.filter((l) => l.is_active).length})
          </button>
          <button
            type="button"
            className={tab === "activity" ? "seg-tab active" : "seg-tab"}
            onClick={() => setTab("activity")}
          >
            Listeners ({activity.length})
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {tab === "links" ? (
          <div className="drawer-body">
            <p className="muted-copy">
              Send a private link so collaborators can listen without downloading source files.
            </p>

            <form className="inline-form" onSubmit={handleCreateLink}>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Label (e.g. Mix notes, A&R)"
                maxLength={120}
              />
              <button type="submit" className="pill-primary-btn">
                <LinkIcon size={14} />
                Create link
              </button>
            </form>

            {latestUrl && (
              <div className="created-link-box">
                <span className="mono-caption">READY TO SHARE — COPY NOW</span>
                <div className="created-link-row">
                  <input type="text" readOnly value={latestUrl} />
                  <button
                    type="button"
                    className="pill-secondary-btn"
                    onClick={() => void handleCopy()}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            <div className="drawer-list">
              {links.length === 0 ? (
                <div className="empty-state-compact">No share links created yet.</div>
              ) : (
                links.map((link) => (
                  <div key={link.id} className="drawer-row">
                    <div>
                      <div className="row-title-line">
                        <strong>{link.label || "Untitled link"}</strong>
                        <span className={link.is_active ? "status-tag live" : "status-tag"}>
                          {link.is_active ? "Active" : "Revoked"}
                        </span>
                      </div>
                      <span className="mono-caption">
                        Created {new Date(link.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="pill-ghost-btn"
                        onClick={() => void handleToggle(link)}
                      >
                        {link.is_active ? "Revoke" : "Restore"}
                      </button>
                      <button
                        type="button"
                        className="icon-ghost-btn"
                        title="Delete link"
                        onClick={() => void handleDelete(link.id)}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="drawer-body">
            <div className="activity-header-row">
              <p className="muted-copy">Playback events from shared links.</p>
              <button
                type="button"
                className="pill-ghost-btn"
                onClick={() => void loadSharingData()}
              >
                Refresh
              </button>
            </div>
            <div className="drawer-list">
              {activity.length === 0 ? (
                <div className="empty-state-compact">
                  No listens recorded yet. Share a link to track plays here.
                </div>
              ) : (
                activity.map((entry) => (
                  <div key={entry.id} className="drawer-row">
                    <div>
                      <strong>{entry.listener_display}</strong>
                      <div className="muted-copy">
                        played &ldquo;{entry.track_title}&rdquo;
                        {entry.share_link_label ? ` · ${entry.share_link_label}` : ""}
                      </div>
                    </div>
                    <span className="mono-caption">
                      {new Date(entry.played_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
