import io
import math
import shutil
import struct
import wave
from array import array
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Track
from app.services.waveform import WAVEFORM_BUCKETS, peaks_from_samples
from tests.conftest import InMemoryStorage

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")


def _make_swelling_wav(seconds: float = 2.0, sample_rate: int = 8000) -> bytes:
    """A 220 Hz tone that fades in, so later peaks are louder than early ones."""
    frames = int(seconds * sample_rate)
    samples = [
        int(32000 * (i / frames) * math.sin(2 * math.pi * 220 * i / sample_rate))
        for i in range(frames)
    ]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(struct.pack("<" + "h" * frames, *samples))
    return buf.getvalue()


def _register(client: TestClient, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": "Artist"},
    )
    return {"Authorization": f"Bearer {reg.json()['access_token']}"}


def test_peaks_are_normalized_and_bucketed() -> None:
    samples = array("h", [0, 100, -400, 200, 50, -50, 800, 0])
    peaks = peaks_from_samples(samples, buckets=4)
    assert peaks == [0.125, 0.5, 0.062, 1.0]


def test_peaks_handle_silence_and_empty_input() -> None:
    assert peaks_from_samples(array("h", [0] * 10), buckets=5) == [0.0] * 5
    assert peaks_from_samples(array("h"), buckets=5) == []


@needs_ffmpeg
def test_upload_stores_waveform_and_endpoints_serve_it(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers = _register(client, "wave@example.com")
    project_id = client.post(
        "/api/v1/projects", json={"name": "Waves"}, headers=headers
    ).json()["id"]

    upload = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=headers,
        files={"file": ("swell.wav", _make_swelling_wav(), "audio/wav")},
    )
    assert upload.status_code == 201
    track_id = upload.json()["id"]

    owned = client.get(f"/api/v1/tracks/{track_id}/waveform", headers=headers)
    assert owned.status_code == 200
    peaks = owned.json()["peaks"]
    assert len(peaks) == WAVEFORM_BUCKETS
    assert max(peaks) == 1.0
    assert peaks[-1] > peaks[0]

    link = client.post(
        f"/api/v1/projects/{project_id}/share-links", json={}, headers=headers
    ).json()
    shared = client.get(f"/api/v1/share/{link['share_token']}/tracks/{track_id}/waveform")
    assert shared.status_code == 200
    assert shared.json()["peaks"] == peaks


@needs_ffmpeg
def test_waveform_is_computed_lazily_when_missing(
    client: TestClient,
    storage: InMemoryStorage,
    db_session: Session,
) -> None:
    headers = _register(client, "lazy@example.com")
    project_id = client.post(
        "/api/v1/projects", json={"name": "Old upload"}, headers=headers
    ).json()["id"]
    track_id = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=headers,
        files={"file": ("old.wav", _make_swelling_wav(), "audio/wav")},
    ).json()["id"]

    track = db_session.get(Track, UUID(track_id))
    track.waveform_peaks = None
    db_session.commit()

    response = client.get(f"/api/v1/tracks/{track_id}/waveform", headers=headers)
    assert response.status_code == 200
    assert len(response.json()["peaks"]) == WAVEFORM_BUCKETS
    db_session.refresh(track)
    assert track.waveform_peaks is not None


def test_waveform_requires_ownership(client: TestClient) -> None:
    owner = _register(client, "owner@example.com")
    stranger = _register(client, "stranger@example.com")
    project_id = client.post(
        "/api/v1/projects", json={"name": "Private"}, headers=owner
    ).json()["id"]
    track_id = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=owner,
        files={"file": ("a.wav", _make_swelling_wav(0.5), "audio/wav")},
    ).json()["id"]

    response = client.get(f"/api/v1/tracks/{track_id}/waveform", headers=stranger)
    assert response.status_code == 404
