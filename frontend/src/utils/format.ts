import type { TrackSummary } from "../api/client";

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "–:––";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatRuntime(tracks: TrackSummary[]): string {
  const total = tracks.reduce((acc, item) => acc + (item.duration_seconds ?? 0), 0);
  if (total <= 0) return "";
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function formatAudioType(mimeType: string | null): string {
  if (!mimeType) return "Audio";
  if (mimeType.includes("wav")) return "WAV";
  if (mimeType.includes("flac")) return "FLAC";
  if (mimeType.includes("mpeg")) return "MP3";
  if (mimeType.includes("mp4") || mimeType.includes("aac")) return "M4A";
  if (mimeType.includes("aiff")) return "AIFF";
  if (mimeType.includes("ogg") || mimeType.includes("opus")) return "OGG";
  return "Audio";
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function pluralize(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
