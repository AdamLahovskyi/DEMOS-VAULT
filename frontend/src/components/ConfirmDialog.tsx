import { useEffect, useState } from "react";

export interface ConfirmRequest {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDialogProps {
  request: ConfirmRequest | null;
  onClose: () => void;
}

/** Small modal that asks before anything is deleted. */
export function ConfirmDialog({ request, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!request) return;
    setBusy(false);
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [request, onClose]);

  if (!request) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="confirm-copy">
          <h3 id="confirm-title">{request.title}</h3>
          <p className="muted-copy">{request.body}</p>
        </div>
        <div className="confirm-actions">
          <button type="button" className="pill-secondary-btn" onClick={onClose} autoFocus>
            Cancel
          </button>
          <button
            type="button"
            className="pill-danger-btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await request.onConfirm();
              } finally {
                onClose();
              }
            }}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
