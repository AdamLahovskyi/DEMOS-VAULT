import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

import filetype

from app.core.config import settings

# Maps detected filetype extensions / MIME types to canonical audio MIME types
_ALLOWED_MIME_BY_EXT: dict[str, str] = {
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "flac": "audio/flac",
    "aiff": "audio/aiff",
    "m4a": "audio/mp4",
    "mp4": "audio/mp4",
    "aac": "audio/aac",
    "ogg": "audio/ogg",
    "opus": "audio/opus",
}


class AudioValidationError(ValueError):
    """Raised when an uploaded file fails audio signature or container validation."""


@dataclass(frozen=True)
class AudioMetadata:
    """Validated audio file properties extracted on the server."""

    extension: str
    mime_type: str
    duration_seconds: float | None


def _probe_with_ffprobe(file_path: Path) -> tuple[bool, float | None]:
    """Run ffprobe if available to confirm an audio stream and read duration."""
    if shutil.which("ffprobe") is None:
        return True, None

    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_streams",
            "-show_format",
            str(file_path),
        ],
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )
    if result.returncode != 0:
        raise AudioValidationError("Corrupted or unreadable audio container")

    try:
        payload = json.loads(result.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise AudioValidationError("Could not inspect audio metadata") from exc

    streams = payload.get("streams", [])
    has_audio = any(stream.get("codec_type") == "audio" for stream in streams)
    if not has_audio:
        raise AudioValidationError("Uploaded file contains no audio stream")

    duration_raw = payload.get("format", {}).get("duration")
    duration: float | None = None
    if duration_raw is not None:
        try:
            duration = round(float(duration_raw), 2)
        except (TypeError, ValueError):
            duration = None

    return True, duration


def validate_audio_file(file_path: Path, original_filename: str) -> AudioMetadata:
    """Validate uploaded audio via magic bytes (and ffprobe when installed)."""
    kind = filetype.guess(str(file_path))
    if kind is None:
        raise AudioValidationError("Unrecognized or unsupported file format")

    detected_ext = kind.extension.lower()
    if detected_ext == "mp4" and original_filename.lower().endswith(".m4a"):
        detected_ext = "m4a"

    allowed_exts = {ext.lower() for ext in settings.allowed_audio_extensions}
    if detected_ext not in allowed_exts or detected_ext not in _ALLOWED_MIME_BY_EXT:
        raise AudioValidationError(f"Unsupported audio format: .{detected_ext}")

    _, duration = _probe_with_ffprobe(file_path)
    return AudioMetadata(
        extension=detected_ext,
        mime_type=_ALLOWED_MIME_BY_EXT[detected_ext],
        duration_seconds=duration,
    )
