from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "DEMOS VAULT"
    environment: str = "development"
    api_prefix: str = "/api/v1"
    secret_key: str = "dev-insecure-secret-change-in-production"
    access_token_expire_minutes: int = 60 * 24 * 7
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:8080"]

    database_url: str = (
        "postgresql+psycopg://demos_vault:demos_vault_dev@localhost:5432/demos_vault"
    )

    minio_endpoint: str = "http://localhost:9000"
    minio_public_endpoint: str = "http://localhost:9000"
    minio_root_user: str = "rustfsadmin"
    minio_root_password: str = "rustfsadmin123"
    minio_bucket: str = "demos-vault-audio"
    minio_region: str = "us-east-1"
    minio_use_ssl: bool = False

    max_audio_file_size_mb: int = 250
    allowed_audio_extensions: list[str] = [
        "mp3",
        "wav",
        "flac",
        "aiff",
        "m4a",
        "aac",
        "ogg",
        "opus",
    ]


settings = Settings()
