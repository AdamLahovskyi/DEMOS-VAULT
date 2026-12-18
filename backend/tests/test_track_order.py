from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Track, TrackStatus


def _register(client: TestClient, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": "Artist"},
    )
    return {"Authorization": f"Bearer {reg.json()['access_token']}"}


def _project_with_tracks(
    client: TestClient,
    db: Session,
    headers: dict[str, str],
    count: int,
) -> tuple[str, list[str]]:
    project_id = client.post(
        "/api/v1/projects", json={"name": "Order EP"}, headers=headers
    ).json()["id"]
    owner_id = UUID(client.get("/api/v1/auth/me", headers=headers).json()["id"])
    ids = []
    for index in range(count):
        track = Track(
            owner_id=owner_id,
            project_id=UUID(project_id),
            title=f"take {index + 1}",
            storage_key=f"users/{owner_id}/{project_id}/take{index + 1}.mp3",
            mime_type="audio/mpeg",
            file_size_bytes=10,
            position=index,
            status=TrackStatus.READY,
        )
        db.add(track)
        db.flush()
        ids.append(str(track.id))
    db.commit()
    return project_id, ids


def _titles(client: TestClient, headers: dict[str, str], project_id: str) -> list[str]:
    detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    return [track["title"] for track in detail["tracks"]]


def test_reorder_saves_the_new_play_order(
    client: TestClient,
    db_session: Session,
) -> None:
    headers = _register(client, "order@example.com")
    project_id, ids = _project_with_tracks(client, db_session, headers, 3)

    response = client.put(
        f"/api/v1/projects/{project_id}/tracks/order",
        json={"track_ids": [ids[2], ids[0], ids[1]]},
        headers=headers,
    )
    assert response.status_code == 200
    assert [t["title"] for t in response.json()] == ["take 3", "take 1", "take 2"]
    assert [t["position"] for t in response.json()] == [0, 1, 2]
    assert _titles(client, headers, project_id) == ["take 3", "take 1", "take 2"]


def test_reorder_rejects_missing_extra_or_duplicate_tracks(
    client: TestClient,
    db_session: Session,
) -> None:
    headers = _register(client, "strict@example.com")
    project_id, ids = _project_with_tracks(client, db_session, headers, 3)
    url = f"/api/v1/projects/{project_id}/tracks/order"

    assert client.put(url, json={"track_ids": ids[:2]}, headers=headers).status_code == 409
    duplicated = {"track_ids": [ids[0], ids[0], ids[1]]}
    assert client.put(url, json=duplicated, headers=headers).status_code == 409
    other_project, other_ids = _project_with_tracks(client, db_session, headers, 1)
    assert (
        client.put(url, json={"track_ids": [*ids, other_ids[0]]}, headers=headers).status_code
        == 409
    )
    assert _titles(client, headers, project_id) == ["take 1", "take 2", "take 3"]


def test_reorder_is_owner_only(client: TestClient, db_session: Session) -> None:
    owner = _register(client, "owner-order@example.com")
    stranger = _register(client, "stranger-order@example.com")
    project_id, ids = _project_with_tracks(client, db_session, owner, 2)

    response = client.put(
        f"/api/v1/projects/{project_id}/tracks/order",
        json={"track_ids": list(reversed(ids))},
        headers=stranger,
    )
    assert response.status_code == 404
    assert _titles(client, owner, project_id) == ["take 1", "take 2"]
