import tempfile
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_current_user
from app.core.config import settings
from app.core.security import create_stream_token, decode_stream_token
from app.db.session import get_db
from app.models import Project, Track, TrackStatus, User
from app.schemas.library import (
    StreamTokenResponse,
    TrackOrderUpdate,
    TrackSummaryResponse,
    TrackUpdate,
    WaveformResponse,
)
from app.services.audio import AudioMetadata, AudioValidationError, validate_audio_file
from app.services.storage import StorageBackend, get_storage
from app.services.streaming import stream_track_response
from app.services.waveform import ensure_track_peaks, safe_compute_peaks

router = APIRouter(tags=["tracks"])


def _get_owned_project(db: Session, project_id: UUID, owner_id: UUID) -> Project:
    project = db.scalar(
        select(Project).where(Project.id == project_id, Project.owner_id == owner_id)
    )
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return project


def _get_owned_track(db: Session, track_id: UUID, owner_id: UUID) -> Track:
    track = db.scalar(
        select(Track).where(Track.id == track_id, Track.owner_id == owner_id)
    )
    if track is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Track not found",
        )
    return track


def _derive_track_title(filename: str | None, explicit_title: str | None) -> str:
    if explicit_title and explicit_title.strip():
        return explicit_title.strip()[:255]
    stem = Path(filename or "Untitled Track").stem.strip()
    return (stem or "Untitled Track")[:255]


async def _receive_audio(file: UploadFile) -> Path:
    """Stream an upload to a temp file, enforcing the size limit; the caller deletes it."""
    max_bytes = settings.max_audio_file_size_mb * 1024 * 1024
    total_bytes = 0
    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        temp_path = Path(tmp.name)
    try:
        with temp_path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"File exceeds {settings.max_audio_file_size_mb} MB limit",
                    )
                out.write(chunk)
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    return temp_path


def _validate_received_audio(temp_path: Path, filename: str | None) -> tuple[AudioMetadata, int]:
    """Check a received file is real, supported audio and return its metadata and size."""
    total_bytes = temp_path.stat().st_size
    if total_bytes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded audio file is empty",
        )
    try:
        metadata = validate_audio_file(temp_path, filename or "upload.bin")
    except AudioValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=str(exc),
        ) from exc
    return metadata, total_bytes


@router.post(
    "/projects/{project_id}/tracks/upload",
    response_model=TrackSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_track(
    project_id: UUID,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> TrackSummaryResponse:
    """Validate and upload an audio file into a project's private object storage."""
    project = _get_owned_project(db, project_id, current_user.id)
    track_id = uuid4()

    temp_path = await _receive_audio(file)
    try:
        metadata, total_bytes = _validate_received_audio(temp_path, file.filename)

        storage_key = (
            f"users/{current_user.id}/projects/{project.id}/{track_id}.{metadata.extension}"
        )
        storage.upload_file(storage_key, temp_path, metadata.mime_type)
        peaks = safe_compute_peaks(temp_path)

        next_position = (
            db.scalar(
                select(func.coalesce(func.max(Track.position), -1)).where(
                    Track.project_id == project.id
                )
            )
            + 1
        )
        track = Track(
            id=track_id,
            project_id=project.id,
            owner_id=current_user.id,
            title=_derive_track_title(file.filename, title),
            storage_key=storage_key,
            duration_seconds=metadata.duration_seconds,
            mime_type=metadata.mime_type,
            file_size_bytes=total_bytes,
            position=next_position,
            status=TrackStatus.READY,
            waveform_peaks=peaks,
        )
        try:
            db.add(track)
            db.commit()
            db.refresh(track)
        except Exception:
            storage.delete_object(storage_key)
            raise

        return TrackSummaryResponse.model_validate(track)
    finally:
        temp_path.unlink(missing_ok=True)


@router.post("/tracks/{track_id}/stream-token", response_model=StreamTokenResponse)
def issue_stream_token(
    track_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamTokenResponse:
    """Issue a short-lived signed URL for browser audio playback."""
    track = _get_owned_track(db, track_id, current_user.id)
    if track.status != TrackStatus.READY:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Track is not ready for playback",
        )
    token = create_stream_token(current_user.id, track.id)
    return StreamTokenResponse(
        stream_url=f"{settings.api_prefix}/tracks/{track.id}/stream?token={token}",
        expires_in_seconds=900,
    )


@router.get("/tracks/{track_id}/stream")
def stream_owned_track(
    track_id: UUID,
    token: str | None = Query(default=None),
    range_header: str | None = Header(default=None, alias="Range"),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> StreamingResponse:
    """Stream an owned track using HTTP byte-range requests."""
    owner_id: UUID | None = current_user.id if current_user is not None else None
    if owner_id is None and token is not None:
        owner_id = decode_stream_token(token, expected_track_id=track_id)

    if owner_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    track = _get_owned_track(db, track_id, owner_id)
    if track.status != TrackStatus.READY:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Track is not ready for playback",
        )

    return stream_track_response(track, storage, range_header)


@router.get("/tracks/{track_id}/waveform", response_model=WaveformResponse)
def get_owned_track_waveform(
    track_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> WaveformResponse:
    """Return waveform peaks for an owned track, computing them on first request."""
    track = _get_owned_track(db, track_id, current_user.id)
    return WaveformResponse(peaks=ensure_track_peaks(track, db, storage))


@router.patch("/tracks/{track_id}", response_model=TrackSummaryResponse)
def update_track(
    track_id: UUID,
    payload: TrackUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TrackSummaryResponse:
    """Rename or reorder a track owned by the current user."""
    track = _get_owned_track(db, track_id, current_user.id)
    if payload.title is not None:
        track.title = payload.title
    if payload.position is not None:
        track.position = payload.position
    db.commit()
    db.refresh(track)
    return TrackSummaryResponse.model_validate(track)


@router.delete("/tracks/{track_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_track(
    track_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> None:
    """Delete a track record and remove its object from storage."""
    track = _get_owned_track(db, track_id, current_user.id)
    storage_key = track.storage_key
    db.delete(track)
    db.commit()
    storage.delete_object(storage_key)


@router.put("/projects/{project_id}/tracks/order", response_model=list[TrackSummaryResponse])
def reorder_tracks(
    project_id: UUID,
    payload: TrackOrderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TrackSummaryResponse]:
    """Save a new play order for all of a project's ready tracks in one step."""
    project = _get_owned_project(db, project_id, current_user.id)
    ready = {
        track.id: track
        for track in db.scalars(
            select(Track).where(
                Track.project_id == project.id,
                Track.status == TrackStatus.READY,
            )
        ).all()
    }

    requested = payload.track_ids
    if len(set(requested)) != len(requested) or set(requested) != set(ready):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The track list changed. Reload the project and try again",
        )

    for position, track_id in enumerate(requested):
        ready[track_id].position = position

    # Tracks still processing keep their relative order after the ready ones.
    pending = db.scalars(
        select(Track)
        .where(Track.project_id == project.id, Track.status != TrackStatus.READY)
        .order_by(Track.position.asc(), Track.created_at.asc())
    ).all()
    for offset, track in enumerate(pending):
        track.position = len(requested) + offset

    db.commit()
    return [TrackSummaryResponse.model_validate(ready[track_id]) for track_id in requested]


@router.put("/tracks/{track_id}/audio", response_model=TrackSummaryResponse)
async def replace_track_audio(
    track_id: UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> TrackSummaryResponse:
    """Swap a track's audio for a new file, keeping its title, place, links and listens."""
    track = _get_owned_track(db, track_id, current_user.id)

    temp_path = await _receive_audio(file)
    try:
        metadata, total_bytes = _validate_received_audio(temp_path, file.filename)

        # A fresh key per version, so stale caches and open streams never mix files
        new_key = (
            f"users/{current_user.id}/projects/{track.project_id}/"
            f"{track.id}-{uuid4().hex[:12]}.{metadata.extension}"
        )
        storage.upload_file(new_key, temp_path, metadata.mime_type)
        peaks = safe_compute_peaks(temp_path)

        old_key = track.storage_key
        track.storage_key = new_key
        track.duration_seconds = metadata.duration_seconds
        track.mime_type = metadata.mime_type
        track.file_size_bytes = total_bytes
        track.waveform_peaks = peaks
        track.status = TrackStatus.READY
        try:
            db.commit()
        except Exception:
            db.rollback()
            storage.delete_object(new_key)
            raise
        db.refresh(track)
        if old_key != new_key:
            storage.delete_object(old_key)
        return TrackSummaryResponse.model_validate(track)
    finally:
        temp_path.unlink(missing_ok=True)
