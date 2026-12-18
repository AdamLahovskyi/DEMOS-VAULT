"""Waveform peak extraction for the player scrubber.

Audio is decoded with ffmpeg to low-rate mono PCM and reduced to a fixed number of
peak buckets in the 0..1 range. Peaks are cached on the track row, so each file is
decoded at most once: on upload, or lazily the first time a player asks for it.
"""

from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
from array import array
from pathlib import Path

from sqlalchemy.orm import Session

from app.models.entities import Track
from app.services.storage import ObjectNotFoundError, StorageBackend

logger = logging.getLogger(__name__)

WAVEFORM_BUCKETS = 160
_DECODE_SAMPLE_RATE = 4000
_DECODE_TIMEOUT_SECONDS = 120


def peaks_from_samples(samples: array, buckets: int = WAVEFORM_BUCKETS) -> list[float]:
    """Reduce signed 16-bit samples to `buckets` normalized absolute peaks."""
    count = len(samples)
    if count == 0 or buckets <= 0:
        return []

    buckets = min(buckets, count)
    peaks: list[float] = []
    for index in range(buckets):
        start = index * count // buckets
        end = max(start + 1, (index + 1) * count // buckets)
        window = samples[start:end]
        peaks.append(float(max(max(window), -min(window))))

    loudest = max(peaks)
    if loudest <= 0:
        return [0.0] * buckets
    return [round(value / loudest, 3) for value in peaks]


def compute_peaks(file_path: Path, buckets: int = WAVEFORM_BUCKETS) -> list[float] | None:
    """Decode an audio file and return its peaks, or None when ffmpeg is unavailable."""
    if shutil.which("ffmpeg") is None:
        return None

    result = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(file_path),
            "-ac",
            "1",
            "-ar",
            str(_DECODE_SAMPLE_RATE),
            "-f",
            "s16le",
            "-",
        ],
        capture_output=True,
        timeout=_DECODE_TIMEOUT_SECONDS,
        check=False,
    )
    if result.returncode != 0:
        return None

    raw = result.stdout
    samples = array("h")
    samples.frombytes(raw[: len(raw) - (len(raw) % 2)])
    return peaks_from_samples(samples, buckets)


def safe_compute_peaks(file_path: Path) -> list[float] | None:
    """Like compute_peaks, but never raises: waveforms are a nicety, not a requirement."""
    try:
        return compute_peaks(file_path)
    except (OSError, subprocess.SubprocessError):
        logger.warning("Waveform extraction failed for %s", file_path, exc_info=True)
        return None


def ensure_track_peaks(track: Track, db: Session, storage: StorageBackend) -> list[float]:
    """Return cached peaks for a track, computing and storing them on first request."""
    if track.waveform_peaks is not None:
        return list(track.waveform_peaks)

    try:
        size = storage.get_size(track.storage_key)
    except ObjectNotFoundError:
        return []
    if size <= 0:
        return []

    with tempfile.TemporaryDirectory() as tmp_dir:
        local_path = Path(tmp_dir) / "audio"
        with local_path.open("wb") as handle:
            for chunk in storage.iter_range(track.storage_key, 0, size - 1, 1024 * 1024):
                handle.write(chunk)
        peaks = safe_compute_peaks(local_path)

    if peaks is None:
        return []

    track.waveform_peaks = peaks
    db.commit()
    return peaks
