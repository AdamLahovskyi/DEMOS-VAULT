import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { formatDuration } from "../utils/format";

const BAR_COUNT = 120;
const PLACEHOLDER = Array.from({ length: BAR_COUNT }, () => 0.08);

interface WaveformScrubberProps {
  peaks: number[] | null;
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
}

/** Resample any number of peaks to a fixed bar count, keeping each window's loudest value. */
function resample(peaks: number[], count: number): number[] {
  if (peaks.length === 0) return PLACEHOLDER;
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * peaks.length) / count);
    const end = Math.max(start + 1, Math.floor(((index + 1) * peaks.length) / count));
    let loudest = 0;
    for (let i = start; i < end; i++) loudest = Math.max(loudest, peaks[i] ?? 0);
    return Math.max(0.06, loudest);
  });
}

export function WaveformScrubber({ peaks, currentTime, duration, onSeek }: WaveformScrubberProps) {
  const clipId = `wave-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const bars = resample(peaks ?? [], BAR_COUNT);
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  function ratioFromEvent(event: PointerEvent<HTMLDivElement>): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!duration) return;
    const step = event.shiftKey ? 15 : 5;
    if (event.key === "ArrowRight") onSeek(Math.min(duration, currentTime + step));
    else if (event.key === "ArrowLeft") onSeek(Math.max(0, currentTime - step));
    else if (event.key === "Home") onSeek(0);
    else return;
    event.preventDefault();
  }

  return (
    <div
      ref={trackRef}
      className={dragging ? "waveform dragging" : "waveform"}
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(duration)}`}
      onKeyDown={handleKey}
      onPointerDown={(event) => {
        if (!duration) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        onSeek(ratioFromEvent(event) * duration);
      }}
      onPointerMove={(event) => {
        const ratio = ratioFromEvent(event);
        setHoverRatio(ratio);
        if (dragging && duration) onSeek(ratio * duration);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onPointerLeave={() => setHoverRatio(null)}
    >
      <svg
        className="waveform-svg"
        viewBox={`0 0 ${BAR_COUNT} 100`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={progress * BAR_COUNT} height="100" />
          </clipPath>
        </defs>
        <g className="waveform-base">
          {bars.map((value, index) => (
            <rect key={index} x={index + 0.2} y={50 - value * 48} width="0.6" height={value * 96} />
          ))}
        </g>
        <g className="waveform-played" clipPath={`url(#${clipId})`}>
          {bars.map((value, index) => (
            <rect key={index} x={index + 0.2} y={50 - value * 48} width="0.6" height={value * 96} />
          ))}
        </g>
      </svg>

      {hoverRatio !== null && duration > 0 && (
        <span className="waveform-hover" style={{ left: `${hoverRatio * 100}%` }}>
          <span className="waveform-hover-time">{formatDuration(hoverRatio * duration)}</span>
        </span>
      )}
      <span className="waveform-head" style={{ left: `${progress * 100}%` }} />
    </div>
  );
}
