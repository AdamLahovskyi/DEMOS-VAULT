import { useEffect, useState } from "react";

import {
  getSharedProject,
  recordSharedListen,
  type SharedProject,
  type TrackSummary,
} from "../api/client";
import { AudioPlayerBar, type PlayableTrack } from "./AudioPlayerBar";
import { BrandMark } from "./BrandMark";
import { LinkIcon, PlayIcon } from "./Icons";
import { ProjectCover } from "./ProjectCover";

interface SharedProjectViewProps {
  token: string;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatFormatBadge(mimeType: string | null): string {
  if (!mimeType) return "AUDIO";
  if (mimeType.includes("wav")) return "WAV";
  if (mimeType.includes("flac")) return "FLAC";
  if (mimeType.includes("mpeg")) return "MP3";
  if (mimeType.includes("mp4") || mimeType.includes("aac")) return "M4A";
  if (mimeType.includes("aiff")) return "AIFF";
  if (mimeType.includes("ogg") || mimeType.includes("opus")) return "OGG";
  return "AUDIO";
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
    if (!project) return;
    const streamUrl = `/api/v1/share/${encodeURIComponent(token)}/tracks/${track.id}/stream`;
    setNowPlaying({
      track,
      streamUrl,
      projectName: project.name,
      projectId: project.id,
    });
  }

  function handlePlaybackStart(track: TrackSummary) {
    void recordSharedListen(token, track.id, listenerName.trim() || undefined).catch(() => {
      // Do not interrupt listener playback if analytics request fails
    });
  }

  if (error) {
    return (
      <div className="shared-page-shell">
        <div className="empty-state-box">
          <h2>Shared project unavailable</h2>
          <p>{error}</p>
          <a className="pill-secondary-btn" href="/">
            Open Demos Vault
          </a>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="shared-page-shell">
        <div className="empty-state-box">
          <p>Loading</p>
        </div>
      </div>
    );
  }

  const playingIndex = nowPlaying
    ? project.tracks.findIndex((track) => track.id === nowPlaying.track.id)
    : -1;

  return (
    <div className="shared-page-shell">
      <header className="shared-topbar">
        <a href="/" aria-label="Demos Vault">
          <BrandMark />
        </a>
        <span className="status-tag live">
          <LinkIcon size={12} />
          Private share
        </span>
      </header>

      <section className="project-hero">
        <ProjectCover
          id={project.id}
          name={project.name}
          size="lg"
          onPlayClick={project.tracks.length > 0 ? () => startTrack(project.tracks[0]) : undefined}
        />

        <div className="project-hero-meta">
          <span className="meta-line">Shared by {project.owner_display_name}</span>
          <h1>{project.name}</h1>
          {project.description && <p className="hero-description">{project.description}</p>}

          <div className="shared-hero-controls">
            <button
              type="button"
              className="pill-primary-btn"
              disabled={project.tracks.length === 0}
              onClick={() => {
                if (project.tracks.length > 0) startTrack(project.tracks[0]);
              }}
            >
              <PlayIcon size={14} />
              Play
            </button>
            <input
              type="text"
              className="listener-name-input"
              value={listenerName}
              onChange={(e) => setListenerName(e.target.value)}
              placeholder="Your name, optional"
              aria-label="Your name, shown to the artist"
              maxLength={120}
            />
          </div>
        </div>
      </section>

      <section className="tracklist-panel">
        <div className="tracklist-header">
          <span>#</span>
          <span>Title</span>
          <span>Format</span>
          <span className="align-right">Time</span>
          <span />
        </div>

        {project.tracks.length === 0 ? (
          <div className="empty-state-box">
            <p>Nothing to play in this project yet</p>
          </div>
        ) : (
          <ul className="studio-tracklist">
            {project.tracks.map((track, idx) => {
              const isPlaying = nowPlaying?.track.id === track.id;
              return (
                <li
                  key={track.id}
                  className={isPlaying ? "studio-track-row active" : "studio-track-row"}
                >
                  <button
                    type="button"
                    className="track-play-cell"
                    onClick={() => startTrack(track)}
                    aria-label={`Play ${track.title}`}
                  >
                    <span className="track-index">{String(idx + 1).padStart(2, "0")}</span>
                    <span className="track-hover-play">
                      <PlayIcon size={13} />
                    </span>
                  </button>

                  <div className="track-title-cell">
                    <button
                      type="button"
                      className="track-title-btn"
                      onClick={() => startTrack(track)}
                    >
                      {track.title}
                    </button>
                  </div>

                  <div className="track-format-cell">
                    <span className="format-pill">{formatFormatBadge(track.mime_type)}</span>
                  </div>

                  <span className="mono-caption align-right">
                    {formatDuration(track.duration_seconds)}
                  </span>

                  <span />
                </li>
              );
            })}
          </ul>
        )}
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
    </div>
  );
}
