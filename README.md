# DEMOS VAULT

Self-hosted private music workspace for artists, producers, and collaborators.

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, FFmpeg (`ffprobe`)
- **Frontend:** React, TypeScript, Vite
- **Database:** PostgreSQL 16
- **Object Storage:** MinIO (S3-compatible, private bucket by default)
- **Reverse Proxy:** Caddy (automatic HTTPS for personal-server deployment)

## Git Workflow

- `main`: stable release branch
- `dev`: integration branch
- `feat/*`, `fix/*`, `chore/*`: short-lived branches created from `dev` and merged back into `dev`

## Quick Start (Local Development)

1. Copy environment config:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL and MinIO:
   ```bash
   docker compose up -d postgres minio minio-init
   ```
3. Run the backend:
   ```bash
   cd backend
   python -m venv .venv
   # Activate venv, then:
   pip install -e ".[dev]"
   uvicorn app.main:app --reload
   ```
4. Run the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Personal Server Deployment

Run the full containerized stack (with Caddy automatic HTTPS if `SITE_ADDRESS` in `.env` is set to your domain):

```bash
docker compose --profile full up -d --build
```
