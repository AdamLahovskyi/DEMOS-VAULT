import { useCallback, useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from "react";

import type { TrackSummary } from "../api/client";
import type { CoverSource } from "../utils/coverImage";
import { formatDuration } from "../utils/format";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, VolumeLevelIcon } from "./Icons";
import { CoverViewer } from "./CoverViewer";
import { ProjectCover } from "./ProjectCover";
import { WaveformScrubber } from "./WaveformScrubber";

export interface PlayableTrack {
  track: TrackSummary;
  streamUrl: string;
  projectName?: string;
  projectId?: string;
  cover?: CoverSource;
  /** Loads normalized peaks for the scrubber; omitted means a flat placeholder. */
  loadWaveform?: () => Promise<number[]>;
}

export interface PlayerControls {
  toggle: () => void;
}

interface AudioPlayerBarProps {
  current: PlayableTrack | null;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPlaybackStart?: (track: TrackSummary) => void;
  onPlayingChange?: (playing: boolean) => void;
  controlRef?: MutableRefObject<PlayerControls | null>;
}

const VOLUME_KEY = "demos_vault_volume";
const MUTED_KEY = "demos_vault_muted";
const UNMUTE_FALLBACK_VOLUME = 0.5;

function readStoredVolume(): number {
  const stored = Number(localStorage.getItem(VOLUME_KEY));
  return Number.isFinite(stored) && stored > 0 && stored <= 1 ? stored : 0.9;
}

function readStoredMuted(): boolean {
  return localStorage.getItem(MUTED_KEY) === "1";
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ["TEXTAREA", "SELECT"].includes(target.tagName)) return true;
  return target instanceof HTMLInputElement && target.type !== "range";
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName) ||
    target.getAttribute("role") === "slider"
  );
}

export function AudioPlayerBar({
  current,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onPlaybackStart,
  onPlayingChange,
  controlRef,
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(readStoredVolume);
  const [muted, setMuted] = useState(readStoredMuted);
  const silent = muted || volume === 0;
  const volumeLevel: 0 | 1 | 2 = silent ? 0 : volume < 0.5 ? 1 : 2;
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [viewingCover, setViewingCover] = useState(false);
  const closeCover = useCallback(() => setViewingCover(false), []);
  const reportedTrackRef = useRef<string | null>(null);

  const trackId = current?.track.id;
  const streamUrl = current?.streamUrl;

  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  function toggle() {
    const audio = audioRef.current;
    if (!audio || !audio.getAttribute("src")) return;
    if (audio.paused) void audio.play().catch(() => setPlaying(false));
    else audio.pause();
  }

  // Keep the imperative handle pointing at the latest toggle.
  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = { toggle };
    return () => {
      controlRef.current = null;
    };
  });

  // Load a new track whenever the selection changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!streamUrl) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    reportedTrackRef.current = null;
    setCurrentTime(0);
    setDuration(current?.track.duration_seconds ?? 0);
    audio.src = streamUrl;
    audio.volume = volume;
    audio.muted = muted;
    void audio.play().catch(() => setPlaying(false));
    // Only a new track or URL should restart playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, streamUrl]);

  // Fetch the waveform for the current track.
  useEffect(() => {
    setPeaks(null);
    if (!current?.loadWaveform) return;
    let cancelled = false;
    current
      .loadWaveform()
      .then((values) => {
        if (!cancelled) setPeaks(values);
      })
      .catch(() => {
        if (!cancelled) setPeaks([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, streamUrl]);

  // Keep the element in step with the mute state.
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
    localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
  }, [muted]);

  // Space toggles playback and M toggles mute, anywhere outside fields and buttons.
  useEffect(() => {
    if (!trackId) return;
    function handleKey(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === "Space" && !isTypingTarget(event.target)) {
        event.preventDefault();
        toggle();
      } else if (event.code === "KeyM" && !isTextField(event.target)) {
        event.preventDefault();
        toggleMute();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  });

  function seek(time: number) {
    setCurrentTime(time);
    if (audioRef.current) audioRef.current.currentTime = time;
  }

  function changeVolume(next: number) {
    setVolume(next);
    if (next > 0) localStorage.setItem(VOLUME_KEY, String(next));
    if (audioRef.current) audioRef.current.volume = next;
    // Moving the slider means the listener wants to hear something
    if (muted && next > 0) setMuted(false);
  }

  function toggleMute() {
    if (!silent) {
      setMuted(true);
      return;
    }
    setMuted(false);
    // Unmuting a slider dragged to zero brings back a usable level
    if (volume === 0) changeVolume(UNMUTE_FALLBACK_VOLUME);
  }

  return (
    <>
      {viewingCover && current && (
        <CoverViewer
          target={{
            id: current.projectId || current.track.project_id,
            name: current.projectName || current.track.title,
            subtitle: current.projectName ? current.track.title : undefined,
            cover: current.cover,
          }}
          onClose={closeCover}
        />
      )}
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          if (current && reportedTrackRef.current !== current.track.id) {
            reportedTrackRef.current = current.track.id;
            onPlaybackStart?.(current.track);
          }
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          if (hasNext) onNext();
        }}
      />

      {current && (
        <footer className="player" aria-label="Player">
          <div className="player-track">
            <button
              type="button"
              className="player-cover-btn"
              aria-label="View cover"
              onClick={() => setViewingCover(true)}
            >
              <ProjectCover
                id={current.projectId || current.track.project_id}
                name={current.projectName || current.track.title}
                size="sm"
                cover={current.cover}
                playing={playing}
              />
            </button>
            <div className="player-track-text">
              <strong className="truncate-text">{current.track.title}</strong>
              <span className="truncate-text">{current.projectName ?? ""}</span>
            </div>
          </div>

          <div className="player-transport">
            <button
              type="button"
              className="player-icon-btn"
              disabled={!hasPrev}
              onClick={onPrev}
              aria-label="Previous track"
            >
              <PrevIcon size={18} />
            </button>
            <button
              type="button"
              className="player-play"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
            </button>
            <button
              type="button"
              className="player-icon-btn"
              disabled={!hasNext}
              onClick={onNext}
              aria-label="Next track"
            >
              <NextIcon size={18} />
            </button>
          </div>

          <div className="player-scrub">
            <WaveformScrubber
              peaks={peaks}
              currentTime={currentTime}
              duration={duration}
              onSeek={seek}
            />
            <span className="player-time">
              {formatDuration(currentTime)}
              <span className="player-time-total"> / {formatDuration(duration)}</span>
            </span>
          </div>

          <div className={silent ? "player-volume is-silent" : "player-volume"}>
            <button
              type="button"
              className="player-mute-btn"
              aria-label={silent ? "Unmute" : "Mute"}
              aria-pressed={silent}
              title={silent ? "Unmute (M)" : "Mute (M)"}
              onClick={toggleMute}
            >
              <VolumeLevelIcon level={volumeLevel} size={18} />
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              style={{ "--fill": `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
              onChange={(event) => changeVolume(Number(event.target.value))}
            />
          </div>
        </footer>
      )}
    </>
  );
}
