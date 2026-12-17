from fastapi.testclient import TestClient


def _register_and_headers(client: TestClient, email: str, name: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": name},
    )
    assert response.status_code == 201
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_folder_and_project_crud_and_nesting(client: TestClient) -> None:
    headers = _register_and_headers(client, "owner@example.com", "Owner")

    root_folder = client.post("/api/v1/folders", json={"name": "2026 Album"}, headers=headers)
    assert root_folder.status_code == 201
    root_id = root_folder.json()["id"]

    sub_folder = client.post(
        "/api/v1/folders",
        json={"name": "Rough Beats", "parent_id": root_id},
        headers=headers,
    )
    assert sub_folder.status_code == 201
    sub_id = sub_folder.json()["id"]

    # Prevent moving parent inside its own child
    cycle = client.patch(
        f"/api/v1/folders/{root_id}",
        json={"parent_id": sub_id},
        headers=headers,
    )
    assert cycle.status_code == 400

    project = client.post(
        "/api/v1/projects",
        json={"name": "Midnight Tape", "description": "Early sketches", "folder_id": sub_id},
        headers=headers,
    )
    assert project.status_code == 201
    project_id = project.json()["id"]
    assert project.json()["folder_id"] == sub_id

    listed = client.get(f"/api/v1/projects?folder_id={sub_id}", headers=headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [project_id]

    detail = client.get(f"/api/v1/projects/{project_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["tracks"] == []

    # Deleting folder keeps project in library root
    deleted_folder = client.delete(f"/api/v1/folders/{sub_id}", headers=headers)
    assert deleted_folder.status_code == 204

    unfiled = client.get("/api/v1/projects?unfiled=true", headers=headers)
    assert unfiled.status_code == 200
    assert [item["id"] for item in unfiled.json()] == [project_id]
    assert unfiled.json()[0]["folder_id"] is None


def test_private_library_isolation_between_users(client: TestClient) -> None:
    alice = _register_and_headers(client, "alice@example.com", "Alice")
    bob = _register_and_headers(client, "bob@example.com", "Bob")

    alice_folder = client.post("/api/v1/folders", json={"name": "Private"}, headers=alice)
    alice_project = client.post(
        "/api/v1/projects",
        json={"name": "Secret Demo", "folder_id": alice_folder.json()["id"]},
        headers=alice,
    )
    project_id = alice_project.json()["id"]
    folder_id = alice_folder.json()["id"]

    # Bob cannot see or mutate Alice's library
    assert client.get("/api/v1/projects", headers=bob).json() == []
    assert client.get("/api/v1/folders", headers=bob).json() == []
    assert client.get(f"/api/v1/projects/{project_id}", headers=bob).status_code == 404
    assert client.patch(f"/api/v1/projects/{project_id}", json={"name": "Hijack"}, headers=bob).status_code == 404
    assert client.delete(f"/api/v1/projects/{project_id}", headers=bob).status_code == 404
    assert client.patch(f"/api/v1/folders/{folder_id}", json={"name": "Hijack"}, headers=bob).status_code == 404
    assert (
        client.post(
            "/api/v1/projects",
            json={"name": "Sneaky", "folder_id": folder_id},
            headers=bob,
        ).status_code
        == 404
    )
