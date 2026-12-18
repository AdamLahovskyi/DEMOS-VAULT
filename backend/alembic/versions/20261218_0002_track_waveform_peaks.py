"""add waveform peaks to tracks

Revision ID: 0002_track_waveform_peaks
Revises: 0001_initial
Create Date: 2026-12-18 12:00:00
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_track_waveform_peaks"
down_revision: str | Sequence[str] | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tracks", sa.Column("waveform_peaks", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("tracks", "waveform_peaks")
