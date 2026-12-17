import re

from fastapi import HTTPException, status
from fastapi.responses import StreamingResponse

from app.models import Track
from app.services.storage import ObjectNotFoundError, StorageBackend

_RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")


def parse_byte_range(range_header: str | None, total_size: int) -> tuple[int, int, bool]:
    """Parse an HTTP Range header and return (start, end, is_partial)."""
    if total_size <= 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Audio object is empty",
        )

    if not range_header:
        return 0, total_size - 1, False

    match = _RANGE_RE.match(range_header.strip())
    if not match:
        raise HTTPException(
            status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
            detail="Invalid Range header",
            headers={"Content-Range": f"bytes */{total_size}"},
        )

    start_raw, end_raw = match.groups()
    if start_raw == "" and end_raw == "":
        raise HTTPException(
            status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
            detail="Empty Range header",
            headers={"Content-Range": f"bytes */{total_size}"},
        )

    if start_raw == "":
        suffix_length = int(end_raw)
        if suffix_length <= 0:
            raise HTTPException(
                status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
                headers={"Content-Range": f"bytes */{total_size}"},
            )
        start = max(total_size - suffix_length, 0)
        end = total_size - 1
    else:
        start = int(start_raw)
        end = int(end_raw) if end_raw else total_size - 1

    if start >= total_size or start > end:
        raise HTTPException(
            status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE,
            detail="Requested range not satisfiable",
            headers={"Content-Range": f"bytes */{total_size}"},
        )

    end = min(end, total_size - 1)
    return start, end, True


def stream_track_response(
    track: Track,
    storage: StorageBackend,
    range_header: str | None,
) -> StreamingResponse:
    """Build a 200 or 206 StreamingResponse from private object storage."""
    try:
        total_size = storage.get_size(track.storage_key)
    except ObjectNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored audio file not found",
        ) from exc

    start, end, is_partial = parse_byte_range(range_header, total_size)
    content_length = end - start + 1
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(content_length),
        "Cache-Control": "private, max-age=0",
    }
    if is_partial:
        headers["Content-Range"] = f"bytes {start}-{end}/{total_size}"

    return StreamingResponse(
        storage.iter_range(track.storage_key, start=start, end=end),
        status_code=status.HTTP_206_PARTIAL_CONTENT if is_partial else status.HTTP_200_OK,
        media_type=track.mime_type or "application/octet-stream",
        headers=headers,
    )
