import type { CSSProperties } from "react";

import { getProjectCoverTheme } from "../utils/artwork";
import { PauseIcon, PlayIcon } from "./Icons";

interface ProjectCoverProps {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
  onPlayClick?: () => void;
  playing?: boolean;
}

/** A tape box with the project name written on a strip of masking tape. */
export function ProjectCover({ id, name, size = "md", onPlayClick, playing = false }: ProjectCoverProps) {
  const theme = getProjectCoverTheme(id);
  const style = {
    "--box": theme.box,
    "--spine": theme.spine,
    "--tape-tilt": `${theme.tilt}deg`,
    "--tape-top": `${theme.top}%`,
    "--tape-left": `${theme.left}%`,
  } as CSSProperties;

  return (
    <div
      className={`project-cover project-cover--${size}${playing ? " is-playing" : ""}`}
      style={style}
    >
      <span className="cover-spine" aria-hidden="true" />
      <span className="cover-tape" aria-hidden="true">
        {size !== "sm" && <span className="cover-tape-text">{name}</span>}
      </span>
      {size !== "sm" && <span className="cover-signal" aria-hidden="true" />}
      {onPlayClick && (
        <button
          type="button"
          className="cover-play-btn"
          aria-label={playing ? `Pause ${name}` : `Play ${name}`}
          onClick={(event) => {
            event.stopPropagation();
            onPlayClick();
          }}
        >
          {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
        </button>
      )}
    </div>
  );
}
