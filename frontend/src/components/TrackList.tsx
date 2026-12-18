import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import type { TrackSummary } from "../api/client";
import { formatAudioType, formatDuration, formatShortDate } from "../utils/format";
import { ActionMenu, type ActionMenuEntry } from "./ActionMenu";
import { GripIcon, PlayIcon } from "./Icons";

interface TrackListProps {
  tracks: TrackSummary[];
  activeTrackId: string | null;
  isPlaying: boolean;
  onPlay: (track: TrackSummary) => void;
  /** Owner-only actions; omit on the shared page. */
  menuFor?: (track: TrackSummary, startRename: () => void) => ActionMenuEntry[];
  onRename?: (track: TrackSummary, title: string) => Promise<void>;
  /** Owner-only; when set, rows can be dragged (or moved with Alt+arrows) to reorder. */
  onReorder?: (next: TrackSummary[]) => void;
  /** Tracks whose audio is being replaced right now */
  busyIds?: ReadonlySet<string>;
}

/** Pixels the pointer must travel before a press becomes a drag instead of a click */
const DRAG_THRESHOLD = 5;

interface DragState {
  id: string;
  from: number;
  to: number;
  offset: number;
  /** Distance between the tops of two neighbouring rows */
  step: number;
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function isInteractive(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest("input, textarea, form, .action-menu, .menu-popover"))
  );
}

/** Three short bars that move while a track plays and rest while it is paused. */
function LevelBars({ moving }: { moving: boolean }) {
  return (
    <span className={moving ? "level-bars moving" : "level-bars"} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function TrackList({
  tracks,
  activeTrackId,
  isPlaying,
  onPlay,
  menuFor,
  onRename,
  onReorder,
  busyIds,
}: TrackListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [drag, setDrag] = useState<DragState | null>(null);
  const listRef = useRef<HTMLOListElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const reorderable = Boolean(onReorder) && tracks.length > 1;

  useEffect(() => () => cleanupRef.current?.(), []);

  function startPress(event: ReactPointerEvent<HTMLElement>, index: number, fromHandle: boolean) {
    if (!reorderable || event.button !== 0 || editingId) return;
    // Touch scrolls the page unless the press starts on the grip
    if (event.pointerType !== "mouse" && !fromHandle) return;
    if (!fromHandle && isInteractive(event.target)) return;

    const rows = Array.from(listRef.current?.children ?? []) as HTMLElement[];
    if (rows.length < 2) return;
    const first = rows[0].getBoundingClientRect();
    const second = rows[1].getBoundingClientRect();
    const step = second.top - first.top;
    const startY = event.clientY;
    const startScroll = window.scrollY;
    const id = tracks[index].id;
    const last = tracks.length - 1;
    let active: DragState | null = null;

    if (fromHandle) event.preventDefault();

    function onMove(moveEvent: PointerEvent) {
      const offset = moveEvent.clientY - startY + (window.scrollY - startScroll);
      if (!active && Math.abs(offset) < DRAG_THRESHOLD) return;
      moveEvent.preventDefault();
      const to = Math.max(0, Math.min(last, index + Math.round(offset / step)));
      active = { id, from: index, to, offset, step };
      setDrag(active);
      document.body.classList.add("is-dragging-track");
    }

    function finish(commit: boolean) {
      cleanup();
      setDrag(null);
      if (!active) return;
      // A drag ends with a click on the row; swallow it so the track does not start
      const swallow = (clickEvent: MouseEvent) => {
        clickEvent.stopPropagation();
        clickEvent.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      if (commit && active.to !== active.from) {
        onReorder?.(moveItem(tracks, active.from, active.to));
      }
    }

    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") finish(false);
    };

    function cleanup() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("is-dragging-track");
      cleanupRef.current = null;
    }

    cleanupRef.current?.();
    cleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }

  function moveWithKeyboard(event: ReactKeyboardEvent<HTMLElement>, index: number) {
    if (!reorderable || !event.altKey || editingId) return;
    const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : -1;
    if (to < 0 || to >= tracks.length) return;
    event.preventDefault();
    onReorder?.(moveItem(tracks, index, to));
    // Keep focus on the moved track's play button
    const movedId = tracks[index].id;
    requestAnimationFrame(() => {
      listRef.current
        ?.querySelector<HTMLElement>(`[data-track-id="${movedId}"] .track-lead`)
        ?.focus();
    });
  }

  function shiftFor(index: number): number {
    if (!drag || index === drag.from) return 0;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -drag.step;
    if (drag.from > drag.to && index < drag.from && index >= drag.to) return drag.step;
    return 0;
  }

  async function submitRename(event: FormEvent<HTMLFormElement>, track: TrackSummary) {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !onRename) return;
    await onRename(track, title);
    setEditingId(null);
  }

  return (
    <ol
      ref={listRef}
      className={[
        "track-list",
        reorderable ? "reorderable" : "",
        drag ? "is-sorting" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {tracks.map((track, idx) => {
        const isActive = track.id === activeTrackId;
        const isEditing = track.id === editingId;
        const isDragged = drag?.id === track.id;
        const isBusy = busyIds?.has(track.id) ?? false;
        const style = isDragged
          ? ({ "--drag-y": `${drag.offset}px` } as CSSProperties)
          : ({ "--drag-y": `${shiftFor(idx)}px` } as CSSProperties);
        const classes = [
          "track-row",
          isActive ? "active" : "",
          isDragged ? "dragging" : "",
          isBusy ? "busy" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <li
            key={track.id}
            data-track-id={track.id}
            className={classes}
            style={style}
            onDoubleClick={() => !isEditing && onPlay(track)}
            onPointerDown={(event) => startPress(event, idx, false)}
            onKeyDown={(event) => moveWithKeyboard(event, idx)}
          >
            {reorderable && (
              <span
                className="track-grip"
                aria-hidden="true"
                title="Drag to reorder (Alt + arrow keys)"
                onPointerDown={(event) => {
                  event.stopPropagation();
                  startPress(event, idx, true);
                }}
              >
                <GripIcon size={14} />
              </span>
            )}
            <button
              type="button"
              className="track-lead"
              onClick={() => onPlay(track)}
              aria-label={`Play ${track.title}`}
              aria-keyshortcuts={reorderable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
            >
              {isActive ? (
                <LevelBars moving={isPlaying} />
              ) : (
                <>
                  <span className="track-index">{idx + 1}</span>
                  <span className="track-hover-play">
                    <PlayIcon size={14} />
                  </span>
                </>
              )}
            </button>

            <div className="track-main">
              {isEditing ? (
                <form className="inline-edit-form" onSubmit={(e) => void submitRename(e, track)}>
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                    aria-label="Track title"
                    autoFocus
                    maxLength={255}
                  />
                  <button type="submit" className="pill-primary-btn">
                    Save
                  </button>
                  <button
                    type="button"
                    className="pill-ghost-btn"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <button type="button" className="track-title" onClick={() => onPlay(track)}>
                    {track.title}
                  </button>
                  <span className="track-sub">
                    {isBusy
                      ? "Uploading new audio"
                      : `${formatAudioType(track.mime_type)} · ${formatShortDate(track.created_at)}`}
                  </span>
                </>
              )}
            </div>

            <span className="track-time">{formatDuration(track.duration_seconds)}</span>

            {menuFor ? (
              <ActionMenu
                label={`More actions for ${track.title}`}
                entries={menuFor(track, () => {
                  setDraft(track.title);
                  setEditingId(track.id);
                })}
              />
            ) : (
              <span />
            )}
          </li>
        );
      })}
    </ol>
  );
}
