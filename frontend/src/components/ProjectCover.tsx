import { getProjectCoverTheme, getProjectMonogram } from "../utils/artwork";
import { PlayIcon } from "./Icons";

interface ProjectCoverProps {
  id: string;
  name: string;
  size?: "sm" | "md" | "lg";
  onPlayClick?: () => void;
  playing?: boolean;
}

export function ProjectCover({ id, name, size = "md", onPlayClick, playing = false }: ProjectCoverProps) {
  const theme = getProjectCoverTheme(id + name);
  const monogram = getProjectMonogram(name);

  return (
    <div
      className={`project-cover project-cover--${size}${playing ? " is-playing" : ""}`}
      style={{ background: theme.background }}
    >
      <div className="cover-vinyl-ring" style={{ borderColor: theme.ring }} />
      <div className="cover-inner-ring" style={{ borderColor: theme.ring }} />
      <span className="cover-monogram" style={{ color: theme.ink }}>
        {monogram}
      </span>
      <span className="cover-dot" style={{ background: theme.accent }} />
      {onPlayClick && (
        <button
          type="button"
          className="cover-play-btn"
          aria-label={`Play ${name}`}
          onClick={(event) => {
            event.stopPropagation();
            onPlayClick();
          }}
        >
          <PlayIcon size={18} />
        </button>
      )}
    </div>
  );
}
