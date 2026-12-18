import { FormEvent, useState } from "react";

import type { TrackSummary } from "../api/client";
import { formatAudioType, formatDuration, formatShortDate } from "../utils/format";
import { ActionMenu, type ActionMenuEntry } from "./ActionMenu";
import { PlayIcon } from "./Icons";

interface TrackListProps {
  tracks: TrackSummary[];
  activeTrackId: string | null;
  isPlaying: boolean;
  onPlay: (track: TrackSummary) => void;
  /** Owner-only actions; omit on the shared page. */
  menuFor?: (track: TrackSummary, startRename: () => void) => ActionMenuEntry[];
  onRename?: (track: TrackSummary, title: string) => Promise<void>;
}

/** Three short bars that move while a track plays and rest while it is paused. */
function LevelBars({ moving }: { moving: boolean }) {
  return (
    <span className={moving ? "level-bars moving" : "level-bars"} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function TrackList({
  tracks,
  activeTrackId,
  isPlaying,
  onPlay,
  menuFor,
  onRename,
}: TrackListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  async function submitRename(event: FormEvent<HTMLFormElement>, track: TrackSummary) {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !onRename) return;
    await onRename(track, title);
    setEditingId(null);
  }

  return (
    <ol className="track-list">
      {tracks.map((track, idx) => {
        const isActive = track.id === activeTrackId;
        const isEditing = track.id === editingId;
        return (
          <li
            key={track.id}
            className={isActive ? "track-row active" : "track-row"}
            onDoubleClick={() => !isEditing && onPlay(track)}
          >
            <button
              type="button"
              className="track-lead"
              onClick={() => onPlay(track)}
              aria-label={`Play ${track.title}`}
            >
              {isActive ? (
                <LevelBars moving={isPlaying} />
              ) : (
                <>
                  <span className="track-index">{idx + 1}</span>
                  <span className="track-hover-play">
                    <PlayIcon size={14} />
                  </span>
                </>
              )}
            </button>

            <div className="track-main">
              {isEditing ? (
                <form className="inline-edit-form" onSubmit={(e) => void submitRename(e, track)}>
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                    aria-label="Track title"
                    autoFocus
                    maxLength={255}
                  />
                  <button type="submit" className="pill-primary-btn">
                    Save
                  </button>
                  <button
                    type="button"
                    className="pill-ghost-btn"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <button type="button" className="track-title" onClick={() => onPlay(track)}>
                    {track.title}
                  </button>
                  <span className="track-sub">
                    {formatAudioType(track.mime_type)} · {formatShortDate(track.created_at)}
                  </span>
                </>
              )}
            </div>

            <span className="track-time">{formatDuration(track.duration_seconds)}</span>

            {menuFor ? (
              <ActionMenu
                label={`More actions for ${track.title}`}
                entries={menuFor(track, () => {
                  setDraft(track.title);
                  setEditingId(track.id);
                })}
              />
            ) : (
              <span />
            )}
          </li>
        );
      })}
    </ol>
  );
}
