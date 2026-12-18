from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _strip_required(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be blank")
    return cleaned


class FolderCreate(BaseModel):
    """Payload to create a new library folder."""

    name: str = Field(min_length=1, max_length=160)
    parent_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _strip_required(value, "Folder name")


class FolderUpdate(BaseModel):
    """Payload to rename or move a folder."""

    name: str | None = Field(default=None, min_length=1, max_length=160)
    parent_id: UUID | None = None
    clear_parent: bool = False

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "Folder name")


class FolderResponse(BaseModel):
    """Folder representation returned by library endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    owner_id: UUID
    parent_id: UUID | None
    name: str
    created_at: datetime
    updated_at: datetime


class ProjectCreate(BaseModel):
    """Payload to create a music project."""

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    folder_id: UUID | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _strip_required(value, "Project name")


class ProjectUpdate(BaseModel):
    """Payload to update project metadata or folder assignment."""

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    folder_id: UUID | None = None
    clear_folder: bool = False

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "Project name")


class TrackSummaryResponse(BaseModel):
    """Track metadata displayed inside a project."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    title: str
    duration_seconds: float | None
    mime_type: str | None
    file_size_bytes: int | None
    position: int
    status: str
    created_at: datetime
    updated_at: datetime


class ProjectSummaryResponse(BaseModel):
    """Project card summary for the library view."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    owner_id: UUID
    folder_id: UUID | None
    name: str
    description: str | None
    track_count: int = 0
    is_shared: bool = False
    cover_version: str | None = None
    created_at: datetime
    updated_at: datetime


class ProjectDetailResponse(ProjectSummaryResponse):
    """Full project detail including ordered tracks."""

    tracks: list[TrackSummaryResponse] = []


class TrackUpdate(BaseModel):
    """Payload to rename or reorder a track within its project."""

    title: str | None = Field(default=None, min_length=1, max_length=255)
    position: int | None = Field(default=None, ge=0)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "Track title")


class TrackOrderUpdate(BaseModel):
    """Every ready track of a project, listed in the order it should play."""

    track_ids: list[UUID] = Field(min_length=1)


class WaveformResponse(BaseModel):
    """Normalized peak amplitudes (0..1) for drawing a track's waveform."""

    peaks: list[float]


class StreamTokenResponse(BaseModel):
    """Short-lived signed stream URL for HTML5 audio playback."""

    stream_url: str
    expires_in_seconds: int = 900
