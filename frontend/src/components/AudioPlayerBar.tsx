import { useEffect, useRef, useState } from "react";

import type { TrackSummary } from "../api/client";

export interface PlayableTrack {
  track: TrackSummary;
  streamUrl: string;
}

interface AudioPlayerBarProps {
  current: PlayableTrack | null;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPlaybackStart?: (track: TrackSummary) => void;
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
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const reportedTrackRef = useRef<string | null>(null);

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
    <footer className="player-bar">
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

      <div className="player-meta">
        <strong>{current.track.title}</strong>
        <span className="muted-tag">{current.track.mime_type || "audio"}</span>
      </div>

      <div className="player-controls">
        <div className="player-buttons">
          <button type="button" className="secondary-btn" disabled={!hasPrev} onClick={onPrev}>
            Prev
          </button>
          <button type="button" className="primary-btn" onClick={togglePlay}>
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="secondary-btn" disabled={!hasNext} onClick={onNext}>
            Next
          </button>
        </div>
        <div className="player-seek">
          <span className="muted-tag">{formatTime(currentTime)}</span>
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
          <span className="muted-tag">{formatTime(duration)}</span>
        </div>
      </div>

      <div className="player-volume">
        <span className="muted-tag">Vol</span>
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
