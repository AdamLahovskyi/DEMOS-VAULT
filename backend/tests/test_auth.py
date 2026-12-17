from fastapi.testclient import TestClient


def test_register_returns_token_and_user(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Producer@Example.com",
            "password": "super-secret-password",
            "display_name": "Studio Adam",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str) and len(data["access_token"]) > 20
    assert data["user"]["email"] == "producer@example.com"
    assert data["user"]["display_name"] == "Studio Adam"
    assert "password_hash" not in data["user"]


def test_register_duplicate_email_returns_conflict(client: TestClient) -> None:
    payload = {
        "email": "dup@example.com",
        "password": "super-secret-password",
        "display_name": "First",
    }
    first = client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    second = client.post(
        "/api/v1/auth/register",
        json={**payload, "email": "DUP@example.com", "display_name": "Second"},
    )
    assert second.status_code == 409


def test_login_and_me_flow(client: TestClient) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "artist@example.com",
            "password": "correct-horse-battery",
            "display_name": "Artist",
        },
    )

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "artist@example.com", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/api/v1/auth/login",
        json={"email": "ARTIST@example.com", "password": "correct-horse-battery"},
    )
    assert good_login.status_code == 200
    token = good_login.json()["access_token"]

    me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == "artist@example.com"
    assert me.json()["display_name"] == "Artist"


def test_me_requires_valid_bearer_token(client: TestClient) -> None:
    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401

    invalid = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not-a-real-jwt"},
    )
    assert invalid.status_code == 401
