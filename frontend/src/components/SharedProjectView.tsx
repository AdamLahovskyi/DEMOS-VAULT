import { useCallback, useEffect, useRef, useState } from "react";

import {
  getSharedProject,
  getSharedTrackWaveform,
  recordSharedListen,
  type SharedProject,
  type TrackSummary,
} from "../api/client";
import { formatRuntime, pluralize } from "../utils/format";
import { AudioPlayerBar, type PlayableTrack, type PlayerControls } from "./AudioPlayerBar";
import { BrandMark } from "./BrandMark";
import { PauseIcon, PlayIcon } from "./Icons";
import { CoverViewer } from "./CoverViewer";
import { ProjectCover } from "./ProjectCover";
import { TrackList } from "./TrackList";

interface SharedProjectViewProps {
  token: string;
}

export function SharedProjectView({ token }: SharedProjectViewProps) {
  const [project, setProject] = useState<SharedProject | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewingCover, setViewingCover] = useState(false);
  const closeCover = useCallback(() => setViewingCover(false), []);
  const [listenerName, setListenerName] = useState("");
  const [nowPlaying, setNowPlaying] = useState<PlayableTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const playerControls = useRef<PlayerControls | null>(null);

  useEffect(() => {
    getSharedProject(token)
      .then(setProject)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "This link no longer works");
      });
  }, [token]);

  function startTrack(track: TrackSummary) {
    if (!project) return;
    if (nowPlaying?.track.id === track.id) {
      playerControls.current?.toggle();
      return;
    }
    const streamUrl = `/api/v1/share/${encodeURIComponent(token)}/tracks/${track.id}/stream`;
    setNowPlaying({
      track,
      streamUrl,
      projectName: project.name,
      projectId: project.id,
      cover: { projectId: project.id, version: project.cover_version, shareToken: token },
      loadWaveform: () => getSharedTrackWaveform(token, track.id).then((res) => res.peaks),
    });
  }

  function handlePlaybackStart(track: TrackSummary) {
    void recordSharedListen(token, track.id, listenerName.trim() || undefined).catch(() => {
      // Never interrupt playback because the listen could not be recorded
    });
  }

  if (error) {
    return (
      <div className="shared-page-shell">
        <div className="empty-state-box">
          <h2>This link no longer works</h2>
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
  const runtime = formatRuntime(project.tracks);
  const projectIsPlaying = nowPlaying !== null && isPlaying;

  return (
    <div className="shared-page-shell">
      <header className="shared-topbar">
        <a href="/" aria-label="Demos Vault">
          <BrandMark />
        </a>
        <span className="meta-line">Private link</span>
      </header>

      {viewingCover && (
        <CoverViewer
          target={{
            id: project.id,
            name: project.name,
            subtitle: `${project.owner_display_name} · ${project.tracks.length} ${project.tracks.length === 1 ? "track" : "tracks"}`,
            cover: { projectId: project.id, version: project.cover_version, shareToken: token },
          }}
          onClose={closeCover}
        />
      )}

      <section className="project-hero">
        <div className="hero-cover">
          <ProjectCover
            id={project.id}
            name={project.name}
            size="lg"
            cover={{ projectId: project.id, version: project.cover_version, shareToken: token }}
            playing={projectIsPlaying}
          />
          <button
            type="button"
            className="cover-view-btn"
            aria-label={`View ${project.name} cover`}
            onClick={() => setViewingCover(true)}
          />
        </div>

        <div className="project-hero-meta">
          <div className="hero-title-row">
            <h1>{project.name}</h1>
            <button
              type="button"
              className="hero-play-btn"
              disabled={project.tracks.length === 0}
              aria-label={projectIsPlaying ? "Pause" : "Play"}
              onClick={() => {
                if (nowPlaying) playerControls.current?.toggle();
                else if (project.tracks.length > 0) startTrack(project.tracks[0]);
              }}
            >
              {projectIsPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
            </button>
          </div>
          <p className="meta-line">
            {project.owner_display_name} · {pluralize(project.tracks.length, "track")}
            {runtime ? ` · ${runtime}` : ""}
          </p>
          {project.description && <p className="hero-description">{project.description}</p>}

          <div className="shared-hero-controls">
            <input
              type="text"
              className="listener-name-input"
              value={listenerName}
              onChange={(e) => setListenerName(e.target.value)}
              placeholder="Your name, optional"
              aria-label="Your name, shown to the artist"
              maxLength={120}
            />
            <span className="mono-caption">Shown to {project.owner_display_name}</span>
          </div>
        </div>
      </section>

      {project.tracks.length === 0 ? (
        <div className="empty-state-box">
          <p>Nothing to play in this project yet</p>
        </div>
      ) : (
        <TrackList
          tracks={project.tracks}
          activeTrackId={nowPlaying?.track.id ?? null}
          isPlaying={isPlaying}
          onPlay={startTrack}
        />
      )}

      <AudioPlayerBar
        current={nowPlaying}
        controlRef={playerControls}
        onPlayingChange={setIsPlaying}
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
