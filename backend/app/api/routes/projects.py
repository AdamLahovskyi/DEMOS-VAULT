from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import Folder, Project, ShareLink, Track, TrackStatus, User
from app.schemas.library import (
    ProjectCreate,
    ProjectDetailResponse,
    ProjectSummaryResponse,
    ProjectUpdate,
    TrackSummaryResponse,
)
from app.services.storage import StorageBackend, get_storage

router = APIRouter(prefix="/projects", tags=["projects"])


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


def _verify_owned_folder(db: Session, folder_id: UUID, owner_id: UUID) -> None:
    folder = db.scalar(
        select(Folder).where(Folder.id == folder_id, Folder.owner_id == owner_id)
    )
    if folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder not found",
        )


def _to_project_summary(db: Session, project: Project) -> ProjectSummaryResponse:
    track_count = db.scalar(
        select(func.count(Track.id)).where(
            Track.project_id == project.id,
            Track.status == TrackStatus.READY,
        )
    ) or 0
    active_share = db.scalar(
        select(ShareLink.id).where(
            ShareLink.project_id == project.id,
            ShareLink.is_active.is_(True),
            or_(ShareLink.expires_at.is_(None), ShareLink.expires_at > datetime.now(UTC)),
        )
    )
    return ProjectSummaryResponse(
        id=project.id,
        owner_id=project.owner_id,
        folder_id=project.folder_id,
        name=project.name,
        description=project.description,
        track_count=track_count,
        is_shared=active_share is not None,
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


@router.get("", response_model=list[ProjectSummaryResponse])
def list_projects(
    folder_id: UUID | None = Query(default=None),
    unfiled: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectSummaryResponse]:
    """List projects owned by the authenticated user."""
    query = select(Project).where(Project.owner_id == current_user.id)
    if unfiled:
        query = query.where(Project.folder_id.is_(None))
    elif folder_id is not None:
        _verify_owned_folder(db, folder_id, current_user.id)
        query = query.where(Project.folder_id == folder_id)

    projects = db.scalars(query.order_by(Project.updated_at.desc(), Project.created_at.desc())).all()
    return [_to_project_summary(db, project) for project in projects]


@router.post("", response_model=ProjectSummaryResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    """Create a new project in the user's library."""
    if payload.folder_id is not None:
        _verify_owned_folder(db, payload.folder_id, current_user.id)

    project = Project(
        owner_id=current_user.id,
        folder_id=payload.folder_id,
        name=payload.name,
        description=payload.description.strip() if payload.description else None,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _to_project_summary(db, project)


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    """Fetch a single owned project with its ordered track list."""
    project = _get_owned_project(db, project_id, current_user.id)
    summary = _to_project_summary(db, project)
    tracks = db.scalars(
        select(Track)
        .where(Track.project_id == project.id, Track.status == TrackStatus.READY)
        .order_by(Track.position.asc(), Track.created_at.asc())
    ).all()
    return ProjectDetailResponse(
        **summary.model_dump(),
        tracks=[TrackSummaryResponse.model_validate(track) for track in tracks],
    )


@router.patch("/{project_id}", response_model=ProjectSummaryResponse)
def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectSummaryResponse:
    """Update project metadata or move it into/out of a folder."""
    project = _get_owned_project(db, project_id, current_user.id)

    if payload.name is not None:
        project.name = payload.name

    if payload.description is not None:
        cleaned = payload.description.strip()
        project.description = cleaned or None

    if payload.clear_folder:
        project.folder_id = None
    elif payload.folder_id is not None:
        _verify_owned_folder(db, payload.folder_id, current_user.id)
        project.folder_id = payload.folder_id

    db.commit()
    db.refresh(project)
    return _to_project_summary(db, project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
) -> None:
    """Delete an owned project, its database records, and stored audio objects."""
    project = _get_owned_project(db, project_id, current_user.id)
    storage_keys = list(
        db.scalars(select(Track.storage_key).where(Track.project_id == project.id)).all()
    )
    db.delete(project)
    db.commit()
    for key in storage_keys:
        storage.delete_object(key)
