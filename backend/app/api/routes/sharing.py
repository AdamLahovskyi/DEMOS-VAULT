import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_optional_current_user
from app.db.session import get_db
from app.models import ListenEvent, Project, ShareLink, Track, TrackStatus, User
from app.schemas.library import TrackSummaryResponse, WaveformResponse
from app.schemas.sharing import (
    ListenActivityItem,
    ListenEventCreate,
    ShareLinkCreate,
    ShareLinkCreatedResponse,
    ShareLinkSummary,
    ShareLinkUpdate,
    SharedProjectResponse,
)
from app.services.storage import StorageBackend, get_storage
from app.services.covers import cover_response, cover_version
from app.services.streaming import stream_track_response
from app.services.waveform import ensure_track_peaks

router = APIRouter(tags=["sharing"])


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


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


def _get_valid_share_link(db: Session, raw_token: str) -> ShareLink:
    token_hash = _hash_token(raw_token)
    link = db.scalar(
        select(ShareLink).where(
            ShareLink.token_hash == token_hash,
            ShareLink.is_active.is_(True),
        )
    )
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link is invalid or revoked",
        )

    if link.expires_at is not None:
        expires_at = (
            link.expires_at
            if link.expires_at.tzinfo is not None
            else link.expires_at.replace(tzinfo=UTC)
        )
        if expires_at <= datetime.now(UTC):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Share link has expired",
            )
    return link


def _get_shared_track(db: Session, project_id: UUID, track_id: UUID) -> Track:
    track = db.scalar(
        select(Track).where(
            Track.id == track_id,
            Track.project_id == project_id,
            Track.status == TrackStatus.READY,
        )
    )
    if track is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Track not found in shared project",
        )
    return track


@router.post(
    "/projects/{project_id}/share-links",
    response_model=ShareLinkCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_share_link(
    project_id: UUID,
    payload: ShareLinkCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ShareLinkCreatedResponse:
    """Create a revocable share link for an owned project."""
    project = _get_owned_project(db, project_id, current_user.id)
    raw_token = secrets.token_urlsafe(32)
    expires_at = (
        datetime.now(UTC) + timedelta(hours=payload.expires_in_hours)
        if payload.expires_in_hours is not None
        else None
    )

    link = ShareLink(
        project_id=project.id,
        created_by=current_user.id,
        token_hash=_hash_token(raw_token),
        label=payload.label,
        is_active=True,
        expires_at=expires_at,
    )
    db.add(link)
    db.commit()
    db.refresh(link)

    return ShareLinkCreatedResponse(
        id=link.id,
        project_id=link.project_id,
        label=link.label,
        is_active=link.is_active,
        expires_at=link.expires_at,
        created_at=link.created_at,
        share_token=raw_token,
        share_url=f"/share/{raw_token}",
    )


@router.get("/projects/{project_id}/share-links", response_model=list[ShareLinkSummary])
def list_share_links(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ShareLinkSummary]:
    """List share links generated for an owned project."""
    project = _get_owned_project(db, project_id, current_user.id)
    links = db.scalars(
        select(ShareLink)
        .where(ShareLink.project_id == project.id)
        .order_by(ShareLink.created_at.desc())
    ).all()
    return [ShareLinkSummary.model_validate(link) for link in links]


@router.patch("/share-links/{link_id}", response_model=ShareLinkSummary)
def update_share_link(
    link_id: UUID,
    payload: ShareLinkUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ShareLinkSummary:
    """Revoke or re-enable an owned project share link."""
    link = db.scalar(
        select(ShareLink).where(
            ShareLink.id == link_id,
            ShareLink.created_by == current_user.id,
        )
    )
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link not found",
        )
    link.is_active = payload.is_active
    db.commit()
    db.refresh(link)
    return ShareLinkSummary.model_validate(link)


@router.delete("/share-links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_share_link(
    link_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Permanently delete a share link owned by the current user."""
    link = db.scalar(
        select(ShareLink).where(
            ShareLink.id == link_id,
            ShareLink.created_by == current_user.id,
        )
    )
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Share link not found",
        )
    db.delete(link)
    db.commit()


@router.get("/projects/{project_id}/activity", response_model=list[ListenActivityItem])
def get_project_activity(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ListenActivityItem]:
    """Return listener activity for an owned project."""
    project = _get_owned_project(db, project_id, current_user.id)
    rows = db.execute(
        select(ListenEvent, Track.title, User.display_name, ShareLink.label)
        .join(Track, ListenEvent.track_id == Track.id)
        .outerjoin(User, ListenEvent.listener_user_id == User.id)
        .outerjoin(ShareLink, ListenEvent.share_link_id == ShareLink.id)
        .where(ListenEvent.project_id == project.id)
        .order_by(ListenEvent.played_at.desc(), ListenEvent.id.desc())
        .limit(200)
    ).all()

    items: list[ListenActivityItem] = []
    for event, track_title, user_display, link_label in rows:
        listener_display = (
            user_display
            or event.listener_label
            or "Anonymous listener"
        )
        items.append(
            ListenActivityItem(
                id=event.id,
                track_id=event.track_id,
                track_title=track_title,
                listener_display=listener_display,
                share_link_label=link_label,
                played_at=event.played_at,
            )
        )
    return items


@router.get("/share/{token}", response_model=SharedProjectResponse)
def get_shared_project(
    token: str,
    db: Session = Depends(get_db),
) -> SharedProjectResponse:
    """Return a shared project's metadata and ready tracks for a valid token."""
    link = _get_valid_share_link(db, token)
    project = db.get(Project, link.project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared project not found",
        )
    owner = db.get(User, project.owner_id)
    tracks = db.scalars(
        select(Track)
        .where(Track.project_id == project.id, Track.status == TrackStatus.READY)
        .order_by(Track.position.asc(), Track.created_at.asc())
    ).all()

    return SharedProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        owner_display_name=owner.display_name if owner else "Artist",
        cover_version=cover_version(project.cover_key),
        tracks=[TrackSummaryResponse.model_validate(track) for track in tracks],
    )


@router.get("/share/{token}/cover")
def get_shared_project_cover(
    token: str,
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> StreamingResponse:
    """Serve the cover image of a project reachable through an active share link."""
    link = _get_valid_share_link(db, token)
    project = db.get(Project, link.project_id)
    return cover_response(project.cover_key if project else None, storage)


@router.get("/share/{token}/tracks/{track_id}/stream")
def stream_shared_track(
    token: str,
    track_id: UUID,
    range_header: str | None = Header(default=None, alias="Range"),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> StreamingResponse:
    """Stream an audio track authorized by an active project share token."""
    link = _get_valid_share_link(db, token)
    track = _get_shared_track(db, link.project_id, track_id)
    return stream_track_response(track, storage, range_header)


@router.get("/share/{token}/tracks/{track_id}/waveform", response_model=WaveformResponse)
def get_shared_track_waveform(
    token: str,
    track_id: UUID,
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> WaveformResponse:
    """Return waveform peaks for a track reachable through an active share link."""
    link = _get_valid_share_link(db, token)
    track = _get_shared_track(db, link.project_id, track_id)
    return WaveformResponse(peaks=ensure_track_peaks(track, db, storage))


@router.post(
    "/share/{token}/tracks/{track_id}/listen",
    status_code=status.HTTP_201_CREATED,
)
def record_shared_listen(
    token: str,
    track_id: UUID,
    payload: ListenEventCreate | None = Body(default=None),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Record a listen event when a shared track starts playback."""
    link = _get_valid_share_link(db, token)
    track = _get_shared_track(db, link.project_id, track_id)

    event = ListenEvent(
        track_id=track.id,
        project_id=track.project_id,
        listener_user_id=current_user.id if current_user is not None else None,
        share_link_id=link.id,
        listener_label=payload.listener_name if payload is not None else None,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return {"listen_event_id": event.id}
