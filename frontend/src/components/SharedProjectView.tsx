import { useEffect, useState } from "react";

import {
  getSharedProject,
  recordSharedListen,
  type SharedProject,
  type TrackSummary,
} from "../api/client";
import { AudioPlayerBar, type PlayableTrack } from "./AudioPlayerBar";

interface SharedProjectViewProps {
  token: string;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function SharedProjectView({ token }: SharedProjectViewProps) {
  const [project, setProject] = useState<SharedProject | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listenerName, setListenerName] = useState("");
  const [nowPlaying, setNowPlaying] = useState<PlayableTrack | null>(null);

  useEffect(() => {
    getSharedProject(token)
      .then(setProject)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Share link unavailable");
      });
  }, [token]);

  function startTrack(track: TrackSummary) {
    const streamUrl = `/api/v1/share/${encodeURIComponent(token)}/tracks/${track.id}/stream`;
    setNowPlaying({ track, streamUrl });
  }

  function handlePlaybackStart(track: TrackSummary) {
    void recordSharedListen(token, track.id, listenerName.trim() || undefined).catch(() => {
      // Do not interrupt listener playback if analytics request fails
    });
  }

  if (error) {
    return (
      <section className="vault-card">
        <h2>Shared project unavailable</h2>
        <p>{error}</p>
        <p style={{ marginTop: "0.75rem" }}>
          <a className="text-link" href="/">
            Open DEMOS VAULT home
          </a>
        </p>
      </section>
    );
  }

  if (!project) {
    return (
      <section className="vault-card">
        <p>Loading shared project...</p>
      </section>
    );
  }

  const playingIndex = nowPlaying
    ? project.tracks.findIndex((track) => track.id === nowPlaying.track.id)
    : -1;

  return (
    <>
      <section className="project-detail">
        <div className="vault-card">
          <span className="privacy-badge">Shared by {project.owner_display_name}</span>
          <h2 style={{ marginTop: "0.65rem" }}>{project.name}</h2>
          {project.description && <p>{project.description}</p>}

          <label className="field" style={{ marginTop: "1rem", maxWidth: "340px" }}>
            <span>Your name (optional, shown to {project.owner_display_name})</span>
            <input
              type="text"
              value={listenerName}
              onChange={(e) => setListenerName(e.target.value)}
              placeholder="e.g. Alex (Mix)"
              maxLength={120}
            />
          </label>
        </div>

        <div className="vault-card">
          <h3>Tracks ({project.tracks.length})</h3>
          {project.tracks.length === 0 ? (
            <p>No tracks are available in this shared project yet.</p>
          ) : (
            <ul className="track-list">
              {project.tracks.map((track, idx) => {
                const isPlaying = nowPlaying?.track.id === track.id;
                return (
                  <li key={track.id} className={isPlaying ? "track-row active" : "track-row"}>
                    <div className="track-info">
                      <span className="muted-tag">{idx + 1}.</span>
                      <strong>{track.title}</strong>
                      <span className="muted-tag">{formatDuration(track.duration_seconds)}</span>
                    </div>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => startTrack(track)}
                    >
                      {isPlaying ? "Playing" : "Play"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <AudioPlayerBar
        current={nowPlaying}
        hasPrev={playingIndex > 0}
        hasNext={playingIndex >= 0 && playingIndex < project.tracks.length - 1}
        onPrev={() => {
          if (playingIndex > 0) startTrack(project.tracks[playingIndex - 1]);
        }}
        onNext={() => {
          if (playingIndex >= 0 && playingIndex < project.tracks.length - 1) {
            startTrack(project.tracks[playingIndex + 1]);
          }
        }}
        onPlaybackStart={handlePlaybackStart}
      />
    </>
  );
}
