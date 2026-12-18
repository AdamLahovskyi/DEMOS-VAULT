import { useEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { getProjectCoverTheme } from "../utils/artwork";
import type { CoverSource } from "../utils/coverImage";
import { XIcon } from "./Icons";
import { ProjectCover } from "./ProjectCover";

export interface CoverViewerTarget {
  id: string;
  name: string;
  subtitle?: string;
  cover?: CoverSource | null;
}

interface CoverViewerProps {
  target: CoverViewerTarget | null;
  onClose: () => void;
}

/** Largest tilt in degrees when the pointer reaches the edge of the screen */
const MAX_TILT = 14;
/** How quickly the cover catches up with the pointer each frame (0..1) */
const FOLLOW = 0.12;

/**
 * Full-screen cover view. The cover leans toward the pointer like a sleeve held up
 * to a lamp, with a soft glare that slides across it.
 */
export function CoverViewer({ target, onClose }: CoverViewerProps) {
  if (!target) return null;
  return createPortal(<CoverViewerStage target={target} onClose={onClose} />, document.body);
}

function CoverViewerStage({
  target,
  onClose,
}: {
  target: CoverViewerTarget;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const theme = getProjectCoverTheme(target.id);

  // Escape closes; focus moves into the dialog and back out afterwards.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener("keydown", handleKey, true);
    return () => {
      document.removeEventListener("keydown", handleKey, true);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  // Pointer-driven tilt, eased every frame and written straight to CSS variables.
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const goal = { x: 0, y: 0, gx: 50, gy: 30 };
    const now = { ...goal };
    let frame = 0;

    function aim(clientX: number, clientY: number) {
      const rect = card!.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = Math.max(-1, Math.min(1, (clientX - cx) / (window.innerWidth / 2)));
      const ny = Math.max(-1, Math.min(1, (clientY - cy) / (window.innerHeight / 2)));
      goal.x = nx;
      goal.y = ny;
      goal.gx = 50 + nx * 45;
      goal.gy = 50 + ny * 45;
    }

    function rest() {
      goal.x = 0;
      goal.y = 0;
      goal.gx = 50;
      goal.gy = 30;
    }

    function tick() {
      now.x += (goal.x - now.x) * FOLLOW;
      now.y += (goal.y - now.y) * FOLLOW;
      now.gx += (goal.gx - now.gx) * FOLLOW;
      now.gy += (goal.gy - now.gy) * FOLLOW;
      card!.style.setProperty("--ry", `${(now.x * MAX_TILT).toFixed(2)}deg`);
      card!.style.setProperty("--rx", `${(-now.y * MAX_TILT).toFixed(2)}deg`);
      card!.style.setProperty("--gx", `${now.gx.toFixed(1)}%`);
      card!.style.setProperty("--gy", `${now.gy.toFixed(1)}%`);
      card!.style.setProperty("--shadow-x", `${(-now.x * 24).toFixed(1)}px`);
      card!.style.setProperty("--shadow-y", `${(32 - now.y * 16).toFixed(1)}px`);
      card!.style.setProperty("--glare", `${(0.08 + Math.hypot(now.x, now.y) * 0.14).toFixed(3)}`);
      frame = requestAnimationFrame(tick);
    }

    const onMove = (event: PointerEvent) => aim(event.clientX, event.clientY);
    const onLeave = (event: PointerEvent) => {
      if (!event.relatedTarget) rest();
    };
    window.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", rest);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", rest);
    };
  }, []);

  return (
    <div
      className="cover-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`${target.name} cover`}
      style={{ "--viewer-tint": theme.box } as CSSProperties}
      onClick={onClose}
    >
      <button
        ref={closeRef}
        type="button"
        className="cover-viewer-close"
        aria-label="Close cover"
        onClick={onClose}
      >
        <XIcon size={18} />
      </button>

      <figure className="cover-viewer-figure" onClick={(event) => event.stopPropagation()}>
        <div className="cover-viewer-stage">
          <div ref={cardRef} className="cover-viewer-card">
            <ProjectCover id={target.id} name={target.name} size="xl" cover={target.cover} />
            <span className="cover-viewer-glare" aria-hidden="true" />
          </div>
        </div>
        <figcaption className="cover-viewer-caption">
          <strong>{target.name}</strong>
          {target.subtitle && <span>{target.subtitle}</span>}
        </figcaption>
      </figure>
    </div>
  );
}
