from fastapi.testclient import TestClient

from tests.conftest import InMemoryStorage
from tests.test_tracks import _create_user_and_project, _make_wav_bytes


def _upload(client: TestClient, headers: dict[str, str], project_id: str, frames: int) -> dict:
    response = client.post(
        f"/api/v1/projects/{project_id}/tracks/upload",
        headers=headers,
        files={"file": ("first mix.wav", _make_wav_bytes(frames), "audio/wav")},
    )
    assert response.status_code == 201
    return response.json()


def test_replace_audio_keeps_the_track_and_swaps_the_file(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _create_user_and_project(client, "swap@example.com")
    original = _upload(client, headers, project_id, 800)
    second = _upload(client, headers, project_id, 800)
    old_keys = set(storage.objects)

    new_audio = _make_wav_bytes(16000)
    response = client.put(
        f"/api/v1/tracks/{original['id']}/audio",
        headers=headers,
        files={"file": ("final master.wav", new_audio, "audio/wav")},
    )
    assert response.status_code == 200
    swapped = response.json()

    assert swapped["id"] == original["id"]
    assert swapped["title"] == original["title"], "the title is kept, not taken from the file"
    assert swapped["position"] == original["position"]
    assert swapped["duration_seconds"] > original["duration_seconds"]

    assert len(storage.objects) == 2, "the old file is removed from storage"
    new_keys = set(storage.objects) - old_keys
    assert len(new_keys) == 1
    assert storage.objects[new_keys.pop()] == new_audio

    detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    assert [t["id"] for t in detail["tracks"]] == [original["id"], second["id"]]

    token = client.post(
        f"/api/v1/tracks/{original['id']}/stream-token", headers=headers
    ).json()["stream_url"]
    streamed = client.get(token)
    assert streamed.status_code in {200, 206}
    assert streamed.content == new_audio


def test_replace_audio_rejects_bad_files_and_keeps_the_old_one(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _create_user_and_project(client, "badswap@example.com")
    track = _upload(client, headers, project_id, 800)
    before = dict(storage.objects)

    response = client.put(
        f"/api/v1/tracks/{track['id']}/audio",
        headers=headers,
        files={"file": ("notes.wav", b"definitely not audio", "audio/wav")},
    )
    assert response.status_code == 415
    assert storage.objects == before


def test_replace_audio_is_owner_only(client: TestClient, storage: InMemoryStorage) -> None:
    owner, project_id = _create_user_and_project(client, "owner-swap@example.com")
    stranger, _ = _create_user_and_project(client, "stranger-swap@example.com")
    track = _upload(client, owner, project_id, 800)
    before = dict(storage.objects)

    response = client.put(
        f"/api/v1/tracks/{track['id']}/audio",
        headers=stranger,
        files={"file": ("mine.wav", _make_wav_bytes(), "audio/wav")},
    )
    assert response.status_code == 404
    assert storage.objects == before
