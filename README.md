# DEMOS VAULT

Self-hosted private music workspace for artists, producers, and collaborators.

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, FFmpeg (`ffprobe`), Argon2id (`pwdlib`), JWT (`pyjwt`)
- **Frontend:** React, TypeScript, Vite
- **Database:** PostgreSQL 16
- **Object Storage:** RustFS (S3-compatible, private bucket auto-created by backend)
- **Reverse Proxy:** Caddy (automatic HTTPS for personal-server deployment)

## MVP Capabilities

1. **Private Account & Library:** Registration/login with Argon2id + Bearer JWTs; user-isolated folders and projects.
2. **Project & Folder Organization:** Nested folders (with cycle prevention) and project CRUD.
3. **Desktop Drag-and-Drop Upload:** Drop individual audio files or entire desktop folders with upload progress, magic-byte validation (`filetype`), and `ffprobe` metadata/duration extraction.
4. **Private Audio Streaming:** HTTP `206 Partial Content` byte-range streaming from private MinIO storage with short-lived track stream tokens.
5. **Share Links & Listener Activity:** High-entropy revocable share links (stored as SHA-256 `token_hash`), guest/collaborator playback at `/share/<token>`, and an owner-facing listener activity log.

## Design Assumptions (Section 8 Baseline)

- **Audio Formats:** `mp3`, `wav`, `flac`, `aiff`, `m4a`, `aac`, `ogg`, `opus` (configurable via `ALLOWED_AUDIO_EXTENSIONS`).
- **Max File Size:** 250 MB per file (configurable via `MAX_AUDIO_FILE_SIZE_MB`).
- **Folder Model:** Folders support nesting with cycle prevention; deleting a folder moves its projects back to the library root.
- **Sharing & Listen Counting:** Share links allow listening without requiring a guest account; guests can optionally enter a display name, and signed-in listeners are identified automatically. Listen events are recorded when playback begins.

## Git Workflow

- `main`: stable release branch
- `dev`: integration branch
- `feat/*`, `fix/*`, `chore/*`: short-lived branches created from `dev` and merged back into `dev`

## Quick Start (Local Development)

1. Copy environment config:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL and RustFS (S3 object storage):
   ```bash
   docker compose up -d postgres s3
   ```
3. Run migrations, tests, and the backend API:
   ```bash
   cd backend
   python -m venv .venv
   # Activate venv, then:
   pip install -e ".[dev]"
   alembic upgrade head
   pytest
   uvicorn app.main:app --reload
   ```
4. Run the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Personal Server Deployment

Set `SECRET_KEY`, database/MinIO credentials, and `SITE_ADDRESS` (your domain for automatic Let's Encrypt HTTPS) in `.env`, then launch the full containerized stack:

```bash
docker compose --profile full up -d --build
```
