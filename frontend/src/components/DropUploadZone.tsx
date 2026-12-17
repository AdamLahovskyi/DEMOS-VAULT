import { DragEvent, useEffect, useRef, useState } from "react";

import { uploadTrackWithProgress, type TrackSummary } from "../api/client";
import { extractDroppedFiles } from "../utils/dropEntries";
import { FolderIcon, UploadIcon } from "./Icons";

interface UploadItemState {
  id: string;
  name: string;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

interface DropUploadZoneProps {
  projectId: string;
  onTrackUploaded: (track: TrackSummary) => void;
}

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "flac", "aiff", "m4a", "aac", "ogg", "opus"]);

function isLikelyAudio(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return file.type.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext);
}

export function DropUploadZone({ projectId, onTrackUploaded }: DropUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadItemState[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.webkitdirectory = true;
    }
  }, []);

  async function processFiles(rawFiles: File[]) {
    const files = rawFiles.filter((file) => file.size > 0 && isLikelyAudio(file));
    const skippedCount = rawFiles.length - files.length;

    const initialEntries: UploadItemState[] = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      name: file.name,
      progress: 0,
      status: "uploading",
    }));

    if (skippedCount > 0) {
      initialEntries.push({
        id: `${Date.now()}-skipped`,
        name: `${skippedCount} non-audio item(s) skipped`,
        progress: 100,
        status: "error",
        error: "Supported: MP3, WAV, FLAC, AIFF, M4A, AAC, OGG, OPUS",
      });
    }

    if (initialEntries.length === 0) return;
    setQueue((prev) => [...initialEntries, ...prev].slice(0, 8));

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const itemId = initialEntries[i].id;
      try {
        const uploaded = await uploadTrackWithProgress(projectId, file, (percent) => {
          setQueue((prev) =>
            prev.map((entry) => (entry.id === itemId ? { ...entry, progress: percent } : entry)),
          );
        });
        setQueue((prev) =>
          prev.map((entry) =>
            entry.id === itemId ? { ...entry, progress: 100, status: "done" } : entry,
          ),
        );
        onTrackUploaded(uploaded);
      } catch (err: unknown) {
        setQueue((prev) =>
          prev.map((entry) =>
            entry.id === itemId
              ? {
                  ...entry,
                  status: "error",
                  error: err instanceof Error ? err.message : "Upload failed",
                }
              : entry,
          ),
        );
      }
    }
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const files = await extractDroppedFiles(event.dataTransfer);
    await processFiles(files);
  }

  return (
    <div className="upload-wrapper">
      <div
        className={dragging ? "drop-strip active" : "drop-strip"}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => void handleDrop(event)}
      >
        <div className="drop-strip-label">
          <UploadIcon size={16} />
          <div>
            <strong>Drop audio files or folders here</strong>
            <span className="mono-caption">WAV · FLAC · MP3 · M4A · AIFF · OGG</span>
          </div>
        </div>
        <div className="upload-buttons">
          <button
            type="button"
            className="pill-secondary-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadIcon size={14} />
            Add files
          </button>
          <button
            type="button"
            className="pill-ghost-btn"
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderIcon size={14} />
            Add folder
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*"
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void processFiles(files);
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void processFiles(files);
          }}
        />
      </div>

      {queue.length > 0 && (
        <ul className="upload-queue">
          {queue.map((item) => (
            <li key={item.id} className="upload-item">
              <div className="upload-item-meta">
                <span>{item.name}</span>
                <span className="mono-caption">
                  {item.status === "uploading"
                    ? `${item.progress}%`
                    : item.status === "done"
                      ? "Ready"
                      : item.error || "Failed"}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill ${item.status}`}
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
