import struct
import zlib

from fastapi.testclient import TestClient

from app.services.covers import MAX_COVER_BYTES
from tests.conftest import InMemoryStorage


def _png_bytes(width: int = 2, height: int = 2) -> bytes:
    """A tiny valid PNG."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    rows = b"".join(b"\x00" + b"\xff\x80\x00" * width for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def _setup(client: TestClient, email: str) -> tuple[dict[str, str], str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "strong-password-123", "display_name": "Artist"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    project = client.post("/api/v1/projects", json={"name": "Cover EP"}, headers=headers)
    return headers, project.json()["id"]


def test_project_starts_with_generated_cover(client: TestClient) -> None:
    headers, project_id = _setup(client, "plain@example.com")
    detail = client.get(f"/api/v1/projects/{project_id}", headers=headers).json()
    assert detail["cover_version"] is None
    assert client.get(f"/api/v1/projects/{project_id}/cover", headers=headers).status_code == 404


def test_upload_replace_serve_and_remove_cover(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _setup(client, "cover@example.com")
    png = _png_bytes()

    first = client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=headers,
        files={"file": ("art.png", png, "image/png")},
    )
    assert first.status_code == 200
    first_version = first.json()["cover_version"]
    assert first_version
    assert len(storage.objects) == 1

    served = client.get(f"/api/v1/projects/{project_id}/cover", headers=headers)
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/png"
    assert served.content == png
    assert "immutable" in served.headers["cache-control"]

    listed = client.get("/api/v1/projects", headers=headers).json()
    assert listed[0]["cover_version"] == first_version

    second = client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=headers,
        files={"file": ("art2.png", _png_bytes(3, 3), "image/png")},
    )
    assert second.status_code == 200
    assert second.json()["cover_version"] != first_version
    assert len(storage.objects) == 1, "replacing a cover removes the old image"

    removed = client.delete(f"/api/v1/projects/{project_id}/cover", headers=headers)
    assert removed.status_code == 200
    assert removed.json()["cover_version"] is None
    assert storage.objects == {}


def test_cover_rejects_non_images_and_oversized_files(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _setup(client, "reject@example.com")

    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    as_svg = client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=headers,
        files={"file": ("art.png", svg, "image/png")},
    )
    assert as_svg.status_code == 415

    too_big = _png_bytes() + b"\x00" * MAX_COVER_BYTES
    oversized = client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=headers,
        files={"file": ("big.png", too_big, "image/png")},
    )
    assert oversized.status_code == 413
    assert storage.objects == {}


def test_cover_is_private_to_owner_and_share_links(client: TestClient) -> None:
    owner, project_id = _setup(client, "owner-cover@example.com")
    stranger, _ = _setup(client, "stranger-cover@example.com")
    png = _png_bytes()
    client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=owner,
        files={"file": ("art.png", png, "image/png")},
    )

    assert client.get(f"/api/v1/projects/{project_id}/cover", headers=stranger).status_code == 404
    assert client.get(f"/api/v1/projects/{project_id}/cover").status_code == 401
    assert (
        client.put(
            f"/api/v1/projects/{project_id}/cover",
            headers=stranger,
            files={"file": ("art.png", png, "image/png")},
        ).status_code
        == 404
    )

    link = client.post(
        f"/api/v1/projects/{project_id}/share-links", json={}, headers=owner
    ).json()
    shared = client.get(f"/api/v1/share/{link['share_token']}")
    assert shared.json()["cover_version"]
    shared_cover = client.get(f"/api/v1/share/{link['share_token']}/cover")
    assert shared_cover.status_code == 200
    assert shared_cover.content == png

    client.patch(f"/api/v1/share-links/{link['id']}", json={"is_active": False}, headers=owner)
    assert client.get(f"/api/v1/share/{link['share_token']}/cover").status_code in {403, 404, 410}


def test_deleting_project_removes_its_cover(
    client: TestClient,
    storage: InMemoryStorage,
) -> None:
    headers, project_id = _setup(client, "gone@example.com")
    client.put(
        f"/api/v1/projects/{project_id}/cover",
        headers=headers,
        files={"file": ("art.png", _png_bytes(), "image/png")},
    )
    assert storage.objects
    client.delete(f"/api/v1/projects/{project_id}", headers=headers)
    assert storage.objects == {}
