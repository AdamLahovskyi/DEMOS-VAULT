import { useEffect, useRef, useState, type MutableRefObject } from "react";

import type { TrackSummary } from "../api/client";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, VolumeIcon } from "./Icons";
import { ProjectCover } from "./ProjectCover";

export interface PlayableTrack {
  track: TrackSummary;
  streamUrl: string;
  projectName?: string;
  projectId?: string;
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

export interface PlayerControls {
  toggle: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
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
  const [volume, setVolume] = useState(0.9);
  const reportedTrackRef = useRef<string | null>(null);

  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = {
      toggle: () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) void audio.play();
        else audio.pause();
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;

    reportedTrackRef.current = null;
    setCurrentTime(0);
    setDuration(current.track.duration_seconds ?? 0);
    audio.src = current.streamUrl;
    audio.volume = volume;
    void audio.play().catch(() => setPlaying(false));
  }, [current]);

  if (!current) {
    return null;
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  }

  return (
    <footer className="player-dock">
      <audio
        ref={audioRef}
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

      <div className="player-track-info">
        <ProjectCover
          id={current.projectId || current.track.project_id}
          name={current.projectName || current.track.title}
          size="sm"
        />
        <div className="player-track-text">
          <strong className="truncate-text">{current.track.title}</strong>
          <span className="mono-caption truncate-text">
            {current.projectName || current.track.mime_type || "audio"}
          </span>
        </div>
      </div>

      <div className="player-center">
        <div className="player-transport">
          <button
            type="button"
            className="icon-ghost-btn"
            disabled={!hasPrev}
            onClick={onPrev}
            aria-label="Previous track"
          >
            <PrevIcon size={16} />
          </button>
          <button
            type="button"
            className="player-play-circle"
            onClick={togglePlay}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          </button>
          <button
            type="button"
            className="icon-ghost-btn"
            disabled={!hasNext}
            onClick={onNext}
            aria-label="Next track"
          >
            <NextIcon size={16} />
          </button>
        </div>

        <div className="player-scrubber">
          <span className="mono-caption">{formatTime(currentTime)}</span>
          <input
            type="range"
            aria-label="Seek timeline"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 1)}
            onChange={(event) => {
              const nextTime = Number(event.target.value);
              setCurrentTime(nextTime);
              if (audioRef.current) {
                audioRef.current.currentTime = nextTime;
              }
            }}
          />
          <span className="mono-caption">{formatTime(duration)}</span>
        </div>
      </div>

      <div className="player-volume-wrap">
        <VolumeIcon size={15} />
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(event) => {
            const nextVol = Number(event.target.value);
            setVolume(nextVol);
            if (audioRef.current) {
              audioRef.current.volume = nextVol;
            }
          }}
        />
      </div>
    </footer>
  );
}
