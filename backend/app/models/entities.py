from datetime import datetime
from enum import StrEnum
from uuid import UUID

from sqlalchemy import JSON, BigInteger, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UUIDTimestampMixin, utc_now


class TrackStatus(StrEnum):
    """Lifecycle status of an uploaded track asset."""

    PENDING = "pending"
    READY = "ready"
    FAILED = "failed"


class User(UUIDTimestampMixin, Base):
    """Registered workspace owner or authenticated listener."""

    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))

    folders: Mapped[list["Folder"]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
    )
    projects: Mapped[list["Project"]] = relationship(
        back_populates="owner",
        cascade="all, delete-orphan",
    )


class Folder(UUIDTimestampMixin, Base):
    """Hierarchical folder for organizing a user's projects."""

    __tablename__ = "folders"

    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    parent_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("folders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(160))

    owner: Mapped["User"] = relationship(back_populates="folders")
    projects: Mapped[list["Project"]] = relationship(back_populates="folder")


class Project(UUIDTimestampMixin, Base):
    """Collection of related tracks (demos, beats, alternate mixes)."""

    __tablename__ = "projects"

    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    folder_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("folders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text(), nullable=True)
    cover_key: Mapped[str | None] = mapped_column(String(512), nullable=True)

    owner: Mapped["User"] = relationship(back_populates="projects")
    folder: Mapped["Folder | None"] = relationship(back_populates="projects")
    tracks: Mapped[list["Track"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="Track.position",
    )
    share_links: Mapped[list["ShareLink"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
    )


class Track(UUIDTimestampMixin, Base):
    """Uploaded audio asset belonging to a project."""

    __tablename__ = "tracks"

    project_id: Mapped[UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
    )
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(512), unique=True)
    duration_seconds: Mapped[float | None] = mapped_column(nullable=True)
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger(), nullable=True)
    position: Mapped[int] = mapped_column(Integer(), default=0)
    status: Mapped[TrackStatus] = mapped_column(
        Enum(TrackStatus, name="track_status"),
        default=TrackStatus.PENDING,
    )
    waveform_peaks: Mapped[list[float] | None] = mapped_column(JSON(), nullable=True)

    project: Mapped["Project"] = relationship(back_populates="tracks")
    listen_events: Mapped[list["ListenEvent"]] = relationship(
        back_populates="track",
        cascade="all, delete-orphan",
    )


class ShareLink(UUIDTimestampMixin, Base):
    """Tokenized share URL granting access to a private project."""

    __tablename__ = "share_links"

    project_id: Mapped[UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
    )
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean(), default=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    project: Mapped["Project"] = relationship(back_populates="share_links")
    listen_events: Mapped[list["ListenEvent"]] = relationship(back_populates="share_link")


class ListenEvent(Base):
    """Playback log entry recorded when a shared or owned track is played."""

    __tablename__ = "listen_events"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer(), "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    track_id: Mapped[UUID] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), index=True)
    project_id: Mapped[UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"),
        index=True,
    )
    listener_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    share_link_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("share_links.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    listener_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    played_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    track: Mapped["Track"] = relationship(back_populates="listen_events")
    share_link: Mapped["ShareLink | None"] = relationship(back_populates="listen_events")


class Notification(Base):
    """Optional owner notification generated by listener activity."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer(), "sqlite"),
        primary_key=True,
        autoincrement=True,
    )
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(64))
    payload: Mapped[str] = mapped_column(Text())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
