import { useEffect, useRef, useState, type ReactNode } from "react";

import { MoreIcon } from "./Icons";

export type ActionMenuEntry =
  | {
      kind?: "item";
      label: string;
      icon?: ReactNode;
      danger?: boolean;
      checked?: boolean;
      onSelect: () => void;
    }
  | { kind: "heading"; label: string }
  | { kind: "divider" };

interface ActionMenuProps {
  label: string;
  entries: ActionMenuEntry[];
  /** "tool" = 40px top-bar button, "row" = small inline button */
  variant?: "tool" | "row";
  align?: "start" | "end";
}

export function ActionMenu({ label, entries, variant = "row", align = "end" }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={open ? "action-menu open" : "action-menu"}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={variant === "tool" ? "tool-btn" : "icon-ghost-btn row-menu-btn"}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreIcon size={variant === "tool" ? 18 : 16} />
      </button>

      {open && (
        <div className={`menu-popover menu-popover--${align}`} role="menu">
          {entries.map((entry, idx) => {
            if (entry.kind === "divider") {
              return <div key={`d-${idx}`} className="menu-divider" role="separator" />;
            }
            if (entry.kind === "heading") {
              return (
                <div key={`h-${idx}`} className="menu-heading">
                  {entry.label}
                </div>
              );
            }
            return (
              <button
                key={`i-${idx}`}
                type="button"
                role="menuitem"
                className={entry.danger ? "menu-item danger" : "menu-item"}
                onClick={() => {
                  setOpen(false);
                  entry.onSelect();
                }}
              >
                <span className="menu-item-icon">{entry.icon}</span>
                <span className="truncate-text">{entry.label}</span>
                {entry.checked && <span className="menu-item-check" aria-label="current" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
