"""Custom project cover images.

A project without a cover keeps its generated tape-box art in the client. Uploaded
covers live next to the project's audio in private storage, under a key that changes
on every upload, so clients can cache a cover forever and still see replacements.
"""

from __future__ import annotations

from pathlib import PurePosixPath
from uuid import UUID, uuid4

import filetype
from fastapi import HTTPException, status
from fastapi.responses import StreamingResponse

from app.services.storage import ObjectNotFoundError, StorageBackend

MAX_COVER_BYTES = 10 * 1024 * 1024

# Raster formats only: no SVG, which could carry script.
COVER_TYPES: dict[str, str] = {
    "jpg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
}


class CoverValidationError(ValueError):
    """Raised when an uploaded cover is not an accepted image."""


def detect_cover_type(data: bytes) -> tuple[str, str]:
    """Return (extension, mime type) from the file's own bytes, not its name."""
    kind = filetype.guess(data[:8192])
    if kind is None or kind.extension not in COVER_TYPES:
        raise CoverValidationError("Cover must be a JPEG, PNG or WebP image")
    return kind.extension, COVER_TYPES[kind.extension]


def build_cover_key(owner_id: UUID, project_id: UUID, extension: str) -> str:
    return f"users/{owner_id}/projects/{project_id}/cover-{uuid4().hex}.{extension}"


def cover_version(cover_key: str | None) -> str | None:
    """A short id that changes whenever the cover is replaced."""
    if not cover_key:
        return None
    return PurePosixPath(cover_key).stem.removeprefix("cover-")


def cover_response(cover_key: str | None, storage: StorageBackend) -> StreamingResponse:
    """Stream a stored cover with long-lived private caching."""
    not_found = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No cover image")
    if not cover_key:
        raise not_found

    extension = PurePosixPath(cover_key).suffix.lstrip(".")
    media_type = COVER_TYPES.get(extension)
    if media_type is None:
        raise not_found

    try:
        size = storage.get_size(cover_key)
    except ObjectNotFoundError as exc:
        raise not_found from exc
    if size <= 0:
        raise not_found

    return StreamingResponse(
        storage.iter_range(cover_key, 0, size - 1),
        media_type=media_type,
        headers={
            "Content-Length": str(size),
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
