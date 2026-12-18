from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.library import TrackSummaryResponse


class ShareLinkCreate(BaseModel):
    """Payload to generate a new project share link."""

    label: str | None = Field(default=None, max_length=120)
    expires_in_hours: int | None = Field(default=None, ge=1, le=24 * 365)

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ShareLinkUpdate(BaseModel):
    """Payload to activate or revoke an existing share link."""

    is_active: bool


class ShareLinkSummary(BaseModel):
    """Owner-facing summary of a project share link (never exposes raw token)."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    label: str | None
    is_active: bool
    expires_at: datetime | None
    created_at: datetime


class ShareLinkCreatedResponse(ShareLinkSummary):
    """Returned once when a share link is created so the owner can copy the URL."""

    share_token: str
    share_url: str


class SharedProjectResponse(BaseModel):
    """Recipient-facing project view authorized by a share token."""

    id: UUID
    name: str
    description: str | None
    owner_display_name: str
    cover_version: str | None = None
    tracks: list[TrackSummaryResponse]


class ListenEventCreate(BaseModel):
    """Optional listener identity supplied when playing from a share link."""

    listener_name: str | None = Field(default=None, max_length=120)

    @field_validator("listener_name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ListenActivityItem(BaseModel):
    """Owner-facing listener activity entry."""

    id: int
    track_id: UUID
    track_title: str
    listener_display: str
    share_link_label: str | None
    played_at: datetime
