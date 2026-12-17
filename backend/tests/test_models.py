from app.db.base import Base
from app.models import entities  # noqa: F401


def test_metadata_contains_expected_tables() -> None:
    expected = {
        "users",
        "folders",
        "projects",
        "tracks",
        "share_links",
        "listen_events",
        "notifications",
    }
    assert expected.issubset(Base.metadata.tables.keys())
