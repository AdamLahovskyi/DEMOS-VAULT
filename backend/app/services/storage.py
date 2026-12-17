from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path
from typing import Protocol

import boto3
from botocore.client import BaseClient
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError

from app.core.config import settings


class ObjectNotFoundError(FileNotFoundError):
    """Raised when a stored audio object is missing from object storage."""


class StorageBackend(Protocol):
    """Interface for private audio object storage."""

    def upload_file(self, key: str, file_path: Path, content_type: str) -> None: ...

    def get_size(self, key: str) -> int: ...

    def iter_range(
        self,
        key: str,
        start: int,
        end: int,
        chunk_size: int = 64 * 1024,
    ) -> Iterator[bytes]: ...

    def delete_object(self, key: str) -> None: ...


class S3ObjectStorage:
    """S3-compatible object storage backend targeting MinIO."""

    def __init__(self, client: BaseClient, bucket: str) -> None:
        self._client = client
        self._bucket = bucket

    def upload_file(self, key: str, file_path: Path, content_type: str) -> None:
        self._client.upload_file(
            str(file_path),
            self._bucket,
            key,
            ExtraArgs={"ContentType": content_type},
        )

    def get_size(self, key: str) -> int:
        try:
            head = self._client.head_object(Bucket=self._bucket, Key=key)
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code")
            if code in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectNotFoundError(key) from exc
            raise
        return int(head["ContentLength"])

    def iter_range(
        self,
        key: str,
        start: int,
        end: int,
        chunk_size: int = 64 * 1024,
    ) -> Iterator[bytes]:
        try:
            obj = self._client.get_object(
                Bucket=self._bucket,
                Key=key,
                Range=f"bytes={start}-{end}",
            )
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code")
            if code in {"404", "NoSuchKey", "NotFound"}:
                raise ObjectNotFoundError(key) from exc
            raise

        body = obj["Body"]
        try:
            while chunk := body.read(chunk_size):
                yield chunk
        finally:
            body.close()

    def delete_object(self, key: str) -> None:
        self._client.delete_object(Bucket=self._bucket, Key=key)


@lru_cache(maxsize=1)
def get_storage() -> StorageBackend:
    """Return the configured S3/MinIO storage backend."""
    client = boto3.client(
        "s3",
        endpoint_url=settings.minio_endpoint,
        aws_access_key_id=settings.minio_root_user,
        aws_secret_access_key=settings.minio_root_password,
        region_name=settings.minio_region,
        use_ssl=settings.minio_use_ssl,
        config=BotoConfig(signature_version="s3v4", s3={"addressing_style": "path"}),
    )
    return S3ObjectStorage(client=client, bucket=settings.minio_bucket)
