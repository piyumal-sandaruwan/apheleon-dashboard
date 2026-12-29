from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Config(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", hide_input_in_errors=True
    )
    supabase_url: str
    supabase_publishable_key: SecretStr
    supabase_jwks_url: str
    database_url: SecretStr
    frontend_url: str = "http://localhost:3000"
    app_env: Literal["development", "production", "testing"] = "development"
    storage_key: SecretStr | None = None
    storage_bucket: str = "apheleon-private"

    @model_validator(mode="after")
    def validate_env(self):
        for site in [self.supabase_url, self.frontend_url]:
            u = urlsplit(site)
            if (
                not u.hostname
                or u.username
                or u.path
                or u.query
                or u.fragment
                or (
                    u.scheme != "https"
                    and not (
                        self.app_env != "production"
                        and u.scheme == "http"
                        and u.hostname in ("localhost", "127.0.0.1")
                    )
                )
            ):
                raise ValueError("Invalid origin")
        if (
            self.supabase_jwks_url
            != self.supabase_url + "/auth/v1/.well-known/jwks.json"
            or not self.supabase_publishable_key.get_secret_value()
        ):
            raise ValueError("Check Supabase settings")
        self.db_url()
        return self

    def db_url(self):
        url = make_url(self.database_url.get_secret_value())
        if (
            url.get_backend_name() != "postgresql"
            or not url.host
            or not url.username
            or not url.database
            or not url.password
            or set(url.query) - {"sslmode", "sslrootcert"}
        ):
            raise ValueError("Invalid PostgreSQL URL")
        ssl = url.query.get("sslmode", "require")
        if ssl not in ("require", "verify-ca", "verify-full"):
            raise ValueError("TLS required")
        return url.set(drivername="postgresql+psycopg").update_query_dict(
            {"sslmode": ssl}
        )


@lru_cache
def config():
    try:
        return Config()
    except Exception:
        raise RuntimeError(
            "Invalid configuration. Check backend/.env against .env.example."
        ) from None
