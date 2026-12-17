from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import Folder, User
from app.schemas.library import FolderCreate, FolderResponse, FolderUpdate

router = APIRouter(prefix="/folders", tags=["folders"])


def _get_owned_folder(db: Session, folder_id: UUID, owner_id: UUID) -> Folder:
    folder = db.scalar(
        select(Folder).where(Folder.id == folder_id, Folder.owner_id == owner_id)
    )
    if folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Folder not found",
        )
    return folder


def _would_create_cycle(
    db: Session,
    owner_id: UUID,
    folder_id: UUID,
    new_parent_id: UUID,
) -> bool:
    """Return True if assigning new_parent_id would create a parent-child cycle."""
    cursor: UUID | None = new_parent_id
    visited: set[UUID] = set()
    while cursor is not None:
        if cursor == folder_id:
            return True
        if cursor in visited:
            return True
        visited.add(cursor)
        parent = db.scalar(
            select(Folder).where(Folder.id == cursor, Folder.owner_id == owner_id)
        )
        cursor = parent.parent_id if parent is not None else None
    return False


@router.get("", response_model=list[FolderResponse])
def list_folders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FolderResponse]:
    """List all folders owned by the authenticated user."""
    folders = db.scalars(
        select(Folder)
        .where(Folder.owner_id == current_user.id)
        .order_by(Folder.name.asc(), Folder.created_at.asc())
    ).all()
    return [FolderResponse.model_validate(folder) for folder in folders]


@router.post("", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
def create_folder(
    payload: FolderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderResponse:
    """Create a folder inside the user's personal library."""
    if payload.parent_id is not None:
        _get_owned_folder(db, payload.parent_id, current_user.id)

    folder = Folder(
        owner_id=current_user.id,
        parent_id=payload.parent_id,
        name=payload.name,
    )
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return FolderResponse.model_validate(folder)


@router.patch("/{folder_id}", response_model=FolderResponse)
def update_folder(
    folder_id: UUID,
    payload: FolderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FolderResponse:
    """Rename a folder or move it under another owned parent folder."""
    folder = _get_owned_folder(db, folder_id, current_user.id)

    if payload.name is not None:
        folder.name = payload.name

    if payload.clear_parent:
        folder.parent_id = None
    elif payload.parent_id is not None:
        _get_owned_folder(db, payload.parent_id, current_user.id)
        if _would_create_cycle(db, current_user.id, folder.id, payload.parent_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot move a folder inside itself or its descendant",
            )
        folder.parent_id = payload.parent_id

    db.commit()
    db.refresh(folder)
    return FolderResponse.model_validate(folder)


@router.delete("/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(
    folder_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a folder while keeping its projects in the library root."""
    folder = _get_owned_folder(db, folder_id, current_user.id)
    db.delete(folder)
    db.commit()
