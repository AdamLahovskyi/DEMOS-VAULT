from collections.abc import Generator, Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services.storage import ObjectNotFoundError, get_storage


class InMemoryStorage:
    """In-memory StorageBackend double for automated tests."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def upload_file(self, key: str, file_path: Path, content_type: str) -> None:
        self.objects[key] = file_path.read_bytes()

    def get_size(self, key: str) -> int:
        if key not in self.objects:
            raise ObjectNotFoundError(key)
        return len(self.objects[key])

    def iter_range(
        self,
        key: str,
        start: int,
        end: int,
        chunk_size: int = 64 * 1024,
    ) -> Iterator[bytes]:
        if key not in self.objects:
            raise ObjectNotFoundError(key)
        slice_data = self.objects[key][start : end + 1]
        for offset in range(0, len(slice_data), chunk_size):
            yield slice_data[offset : offset + chunk_size]

    def delete_object(self, key: str) -> None:
        self.objects.pop(key, None)


@pytest.fixture()
def storage() -> InMemoryStorage:
    """Provide an isolated in-memory object store per test."""
    return InMemoryStorage()


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide a clean, isolated in-memory SQLite session for each test."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session, storage: InMemoryStorage) -> Generator[TestClient, None, None]:
    """Provide a TestClient wired to isolated DB and object storage."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    def _override_get_storage() -> InMemoryStorage:
        return storage

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_storage] = _override_get_storage
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
