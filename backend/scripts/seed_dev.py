"""Seed a local development account with folders, projects and generated audio.

Usage (API must be running on localhost:8000, ffmpeg on PATH):
    python scripts/seed_dev.py

Creates the dev account below if it does not exist yet. Local development only.
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import httpx

API = "http://localhost:8000/api/v1"
DEV_EMAIL = "dev@demos.test"
DEV_PASSWORD = "devpassword123"
DEV_NAME = "Dev Producer"

FOLDERS = ["2026 Album Demos", "Beats for others"]
PROJECTS = [
    ("Late Night Tape", "124 BPM · rough mixes", 0, [
        ("intro sketch", 220, 38), ("night drive v3", 330, 154),
        ("hook idea (voice memo)", 440, 47), ("bridge alt take", 262, 96),
    ]),
    ("Cold Water EP", "stems from the cabin sessions", 0, [
        ("cold water", 196, 181), ("pine", 247, 143), ("ferry home", 294, 209),
    ]),
    ("Basement Loops", "140 BPM", 1, [("loop 01", 110, 32), ("loop 02 tape", 165, 28)]),
    ("Voice memos", None, None, [("melody 3am", 523, 19)]),
    ("Untitled collab w/ Mara", "waiting on vocals", 1, [("verse instrumental", 330, 124)]),
]


def make_tone(path: Path, freq: int, seconds: int) -> None:
    # A pulsing tone with a slow swell, so waveforms have visible shape.
    expr = (
        f"sin(2*PI*{freq}*t)*(0.35+0.3*sin(2*PI*0.5*t))*(0.6+0.4*sin(2*PI*2*t))"
    )
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
         f"aevalsrc='{expr}':s=22050:d={seconds}", "-ac", "1", "-b:a", "64k", str(path)],
        check=True,
    )


def main() -> int:
    with httpx.Client(base_url=API, timeout=60) as client:
        resp = client.post("/auth/login", json={"email": DEV_EMAIL, "password": DEV_PASSWORD})
        if resp.status_code != 200:
            resp = client.post(
                "/auth/register",
                json={"email": DEV_EMAIL, "password": DEV_PASSWORD, "display_name": DEV_NAME},
            )
            resp.raise_for_status()
        token = resp.json()["access_token"]
        client.headers["Authorization"] = f"Bearer {token}"

        if client.get("/projects").json():
            print("Dev account already has projects; nothing to seed.")
            return 0

        folder_ids = [client.post("/folders", json={"name": n}).json()["id"] for n in FOLDERS]

        with tempfile.TemporaryDirectory() as tmp:
            for name, desc, folder_idx, tracks in PROJECTS:
                body: dict[str, object] = {"name": name}
                if desc:
                    body["description"] = desc
                if folder_idx is not None:
                    body["folder_id"] = folder_ids[folder_idx]
                project = client.post("/projects", json=body).json()
                for title, freq, seconds in tracks:
                    audio = Path(tmp) / f"{title}.mp3"
                    make_tone(audio, freq, seconds)
                    with audio.open("rb") as fh:
                        r = client.post(
                            f"/projects/{project['id']}/tracks/upload",
                            files={"file": (audio.name, fh, "audio/mpeg")},
                            data={"title": title},
                        )
                    r.raise_for_status()
                print(f"seeded {name} ({len(tracks)} tracks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
