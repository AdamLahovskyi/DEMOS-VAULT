import io
import struct
import wave
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ShareLink


def _make_wav_bytes(duration_frames: int = 400, sample_rate: int = 8000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(struct.pack("<" + "h" * duration_frames, *([0] * duration_frames)))
    return buf.getvalue()


def _register(client: TestClient, email: str, name: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": name},
    )
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_share_link_lifecycle_listen_tracking_and_revocation(
    client: TestClient,
    db_session: Session,
) -> None:
    owner_headers = _register(client, "producer@example.com", "Producer")
    collab_headers = _register(client, "vocalist@example.com", "Vocalist")

    project = client.post(
        "/api/v1/projects",
        json={"name": "Summer EP", "description": "Need hook feedback"},
        headers=owner_headers,
    ).json()
    project_id = project["id"]

    track = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=owner_headers,
        files={"file": ("hook-v1.wav", _make_wav_bytes(), "audio/wav")},
    ).json()
    track_id = track["id"]

    # Non-owner cannot create share links or inspect activity
    assert (
        client.post(
            f"/api/v1/projects/{project_id}/share-links",
            json={"label": "Unauthorized"},
            headers=collab_headers,
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/projects/{project_id}/activity", headers=collab_headers).status_code == 404

    # Owner creates a share link; raw token is hashed in DB
    created_link = client.post(
        f"/api/v1/projects/{project_id}/share-links",
        json={"label": "For Vocalist"},
        headers=owner_headers,
    )
    assert created_link.status_code == 201
    link_data = created_link.json()
    raw_token = link_data["share_token"]
    link_id = link_data["id"]

    stored_link = db_session.scalar(select(ShareLink).where(ShareLink.id == UUID(link_id)))
    assert stored_link is not None
    assert stored_link.token_hash != raw_token

    # Recipient opens shared project and streams audio
    shared_view = client.get(f"/api/v1/share/{raw_token}")
    assert shared_view.status_code == 200
    assert shared_view.json()["name"] == "Summer EP"
    assert shared_view.json()["owner_display_name"] == "Producer"
    assert len(shared_view.json()["tracks"]) == 1

    stream = client.get(f"/api/v1/share/{raw_token}/tracks/{track_id}/stream")
    assert stream.status_code == 200

    # Guest listener records named listen event + authenticated collaborator records user listen
    guest_listen = client.post(
        f"/api/v1/share/{raw_token}/tracks/{track_id}/listen",
        json={"listener_name": "Mix Engineer"},
    )
    assert guest_listen.status_code == 201

    auth_listen = client.post(
        f"/api/v1/share/{raw_token}/tracks/{track_id}/listen",
        headers=collab_headers,
    )
    assert auth_listen.status_code == 201

    activity = client.get(f"/api/v1/projects/{project_id}/activity", headers=owner_headers)
    assert activity.status_code == 200
    listeners = [item["listener_display"] for item in activity.json()]
    assert "Vocalist" in listeners
    assert "Mix Engineer" in listeners

    # Revoking link immediately blocks access
    revoked = client.patch(
        f"/api/v1/share-links/{link_id}",
        json={"is_active": False},
        headers=owner_headers,
    )
    assert revoked.status_code == 200
    assert client.get(f"/api/v1/share/{raw_token}").status_code == 404
    assert client.get(f"/api/v1/share/{raw_token}/tracks/{track_id}/stream").status_code == 404
