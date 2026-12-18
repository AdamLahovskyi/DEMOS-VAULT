import { DragEvent, useEffect, useRef, useState, type ReactNode } from "react";

import { uploadTrackWithProgress, type TrackSummary } from "../api/client";
import { extractDroppedFiles } from "../utils/dropEntries";
import { UploadIcon } from "./Icons";

interface UploadItemState {
  id: string;
  name: string;
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

export interface UploadPickers {
  pickFiles: () => void;
  pickFolder: () => void;
}

interface DropUploadZoneProps {
  projectId: string;
  projectName: string;
  onTrackUploaded: (track: TrackSummary) => void;
  /** Page content. The whole area accepts dropped files and folders. */
  children: (pickers: UploadPickers) => ReactNode;
}

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "flac", "aiff", "m4a", "aac", "ogg", "opus"]);

function isLikelyAudio(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return file.type.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext);
}

export function DropUploadZone({
  projectId,
  projectName,
  onTrackUploaded,
  children,
}: DropUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<UploadItemState[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);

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
    dragDepth.current = 0;
    setDragging(false);
    const files = await extractDroppedFiles(event.dataTransfer);
    await processFiles(files);
  }

  const pickers: UploadPickers = {
    pickFiles: () => fileInputRef.current?.click(),
    pickFolder: () => folderInputRef.current?.click(),
  };

  return (
    <div
      className="drop-surface"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => void handleDrop(event)}
    >
      {children(pickers)}

      {queue.length > 0 && (
        <ul className="upload-queue" aria-label="Uploads">
          {queue.map((item) => (
            <li key={item.id} className="upload-item">
              <div className="upload-item-meta">
                <span className="truncate-text">{item.name}</span>
                <span className={item.status === "error" ? "upload-status error" : "upload-status"}>
                  {item.status === "uploading"
                    ? `${item.progress}%`
                    : item.status === "done"
                      ? "Added"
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

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <UploadIcon size={20} />
            <strong>Drop to add to {projectName}</strong>
            <span className="mono-caption">MP3 WAV FLAC AIFF M4A AAC OGG OPUS</span>
          </div>
        </div>
      )}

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
  );
}
