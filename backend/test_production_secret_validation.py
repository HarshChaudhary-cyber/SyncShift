import pytest
from app.config import DEFAULT_DEV_SECRET, Settings


def test_dev_environment_allows_default_secret():
    """Local development environment allows default fallback secret without error."""
    s = Settings(
        ENV="development",
        JWT_SECRET=DEFAULT_DEV_SECRET,
        SECRET_KEY=DEFAULT_DEV_SECRET,
    )
    assert s.JWT_SECRET == DEFAULT_DEV_SECRET
    assert s.SECRET_KEY == DEFAULT_DEV_SECRET


def test_production_rejects_default_secret():
    """Production environment strictly refuses to start with the public default secret."""
    with pytest.raises(RuntimeError) as exc_info:
        Settings(
            ENV="production",
            JWT_SECRET=DEFAULT_DEV_SECRET,
            SECRET_KEY=DEFAULT_DEV_SECRET,
        )
    assert "Refusing to start with an insecure default secret" in str(exc_info.value)
    assert "JWT_SECRET must be set to a unique value >= 32 characters" in str(exc_info.value)


def test_production_rejects_short_secret():
    """Production environment rejects secrets shorter than 32 characters."""
    with pytest.raises(RuntimeError) as exc_info:
        Settings(
            ENV="production",
            JWT_SECRET="short_secret_under_32_chars",
            SECRET_KEY="short_secret_under_32_chars",
        )
    assert "Refusing to start with an insecure default secret" in str(exc_info.value)


def test_production_rejects_empty_secret():
    """Production environment rejects empty or whitespace-only secrets."""
    with pytest.raises(RuntimeError) as exc_info:
        Settings(
            ENV="production",
            JWT_SECRET="   ",
            SECRET_KEY="   ",
        )
    assert "Refusing to start with an insecure default secret" in str(exc_info.value)


def test_production_accepts_secure_secret():
    """Production environment boots normally when a unique 32+ character secret is provided."""
    secure_secret = "production-secure-entropy-key-over-32-characters-long!!"
    s = Settings(
        ENV="production",
        JWT_SECRET=secure_secret,
    )
    assert s.JWT_SECRET == secure_secret
    # SECRET_KEY should automatically synchronize if left default
    assert s.SECRET_KEY == secure_secret


def test_health_endpoints_return_minimal_ok():
    """Health probes return minimal ok payload with security headers and no secret leakage."""
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    for path in ("/health", "/api/v1/health"):
        resp = client.get(path)
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}
        assert resp.headers.get("X-Content-Type-Options") == "nosniff"
        assert resp.headers.get("X-Frame-Options") == "DENY"


def test_postgresql_url_normalization_uses_psycopg2():
    """Bare postgres:// and postgresql:// URLs normalize to postgresql+psycopg2:// cleanly."""
    from app.database import normalize_database_url

    assert normalize_database_url("postgresql://u:p@host:5432/db") == "postgresql+psycopg2://u:p@host:5432/db"
    assert normalize_database_url("postgres://u:p@host:5432/db") == "postgresql+psycopg2://u:p@host:5432/db"
    assert normalize_database_url("postgresql+psycopg2://u:p@host:5432/db") == "postgresql+psycopg2://u:p@host:5432/db"
    assert normalize_database_url("sqlite:///./syncshift.db") == "sqlite:///./syncshift.db"
