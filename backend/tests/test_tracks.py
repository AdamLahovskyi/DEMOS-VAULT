import io
import struct
import wave

from fastapi.testclient import TestClient

from tests.conftest import InMemoryStorage


def _make_wav_bytes(duration_frames: int = 800, sample_rate: int = 8000) -> bytes:
    """Create a valid minimal PCM WAV file in memory."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(struct.pack("<" + "h" * duration_frames, *([0] * duration_frames)))
    return buf.getvalue()


def _create_user_and_project(client: TestClient, email: str) -> tuple[dict[str, str], str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": "Artist"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    proj = client.post("/api/v1/projects", json={"name": "Demo EP"}, headers=headers)
    return headers, proj.json()["id"]


def test_upload_rejects_non_audio_file_even_with_audio_mime(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _create_user_and_project(client, "sig@example.com")
    response = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=headers,
        files={"file": ("fake.wav", b"not actually a wav file", "audio/wav")},
    )
    assert response.status_code == 415
    assert storage.objects == {}


def test_upload_stream_range_and_delete_track(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _create_user_and_project(client, "wav@example.com")
    wav_bytes = _make_wav_bytes()

    upload = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=headers,
        files={"file": ("sunset-beat.wav", wav_bytes, "audio/wav")},
    )
    assert upload.status_code == 201
    track = upload.json()
    assert track["title"] == "sunset-beat"
    assert track["mime_type"] == "audio/wav"
    assert track["status"] == "ready"
    assert len(storage.objects) == 1

    # Issue signed stream URL for <audio> playback and test byte-range response
    token_res = client.post(f"/api/v1/tracks/{track['id']}/stream-token", headers=headers)
    assert token_res.status_code == 200
    stream_url = token_res.json()["stream_url"]

    partial = client.get(stream_url, headers={"Range": "bytes=0-15"})
    assert partial.status_code == 206
    assert partial.headers["content-range"] == f"bytes 0-15/{len(wav_bytes)}"
    assert partial.content == wav_bytes[:16]

    # Another user cannot stream or delete the track
    other_reg = client.post(
        "/api/v1/auth/register",
        json={"email": "other@example.com", "password": "strong-password-123", "display_name": "Other"},
    )
    other_headers = {"Authorization": f"Bearer {other_reg.json()['access_token']}"}
    assert client.get(f"/api/v1/tracks/{track['id']}/stream", headers=other_headers).status_code == 404
    assert client.delete(f"/api/v1/tracks/{track['id']}", headers=other_headers).status_code == 404

    # Owner deletes track -> DB and storage object removed
    deleted = client.delete(f"/api/v1/tracks/{track['id']}", headers=headers)
    assert deleted.status_code == 204
    assert storage.objects == {}
