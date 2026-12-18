import { useState, type CSSProperties } from "react";

import { getProjectCoverTheme } from "../utils/artwork";
import { useCoverUrl, type CoverSource } from "../utils/coverImage";
import { PauseIcon, PlayIcon } from "./Icons";

interface ProjectCoverProps {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  /** Custom cover image; without a version the generated tape box is shown */
  cover?: CoverSource | null;
  busy?: boolean;
  onPlayClick?: () => void;
  playing?: boolean;
}

/**
 * The project's own image when one is set, otherwise a generated tape box with the
 * project name written on a strip of masking tape.
 */
export function ProjectCover({
  id,
  name,
  size = "md",
  cover,
  busy = false,
  onPlayClick,
  playing = false,
}: ProjectCoverProps) {
  const theme = getProjectCoverTheme(id);
  const imageUrl = useCoverUrl(cover);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const hasCustom = Boolean(cover?.version);

  const style = {
    "--box": theme.box,
    "--spine": theme.spine,
    "--tape-tilt": `${theme.tilt}deg`,
    "--tape-top": `${theme.top}%`,
    "--tape-left": `${theme.left}%`,
  } as CSSProperties;

  const classes = [
    "project-cover",
    `project-cover--${size}`,
    playing ? "is-playing" : "",
    hasCustom ? "has-image" : "",
    busy ? "is-busy" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} style={style}>
      {hasCustom ? (
        imageUrl && (
          <img
            className={loadedUrl === imageUrl ? "cover-image loaded" : "cover-image"}
            src={imageUrl}
            alt=""
            draggable={false}
            onLoad={() => setLoadedUrl(imageUrl)}
          />
        )
      ) : (
        <>
          <span className="cover-spine" aria-hidden="true" />
          <span className="cover-tape" aria-hidden="true">
            {size !== "sm" && <span className="cover-tape-text">{name}</span>}
          </span>
        </>
      )}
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
