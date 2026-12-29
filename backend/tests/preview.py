"""Ephemeral loopback UI test fixture. No connections to Supabase or PostgreSQL."""

import os
import time

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app import schema_v1 as s
from app.db import session
from app.domain import add
from app.seed import seed
from app import auth
from app.main import build
import jwt
from cryptography.hazmat.primitives.asymmetric import ec
import uvicorn


def preview():
    os.environ.update(
        APP_ENV="testing",
        SUPABASE_URL="http://127.0.0.1:8104",
        SUPABASE_JWKS_URL="http://127.0.0.1:8104/auth/v1/.well-known/jwks.json",
        SUPABASE_PUBLISHABLE_KEY="fixture",
        DATABASE_URL="postgresql://fixture:fixture@localhost/invalid",
        FRONTEND_URL="http://127.0.0.1:3104",
    )
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    s.metadata.create_all(engine)
    with Session(engine) as db, db.begin():
        owner = add(
            db,
            s.profiles,
            name="Avery Stone",
            email="owner@example.com",
            role="Owner",
            active=True,
        )
        seed(db, owner)
    key = ec.generate_private_key(ec.SECP256R1())

    class Keys:
        def get_signing_key_from_jwt(self, token):
            self.key = key.public_key()
            return self

    auth.jwks = Keys
    app = build()
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:3104"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    def isolated():
        with Session(engine) as db:
            yield db
            db.commit()

    app.dependency_overrides[session] = isolated
    import asyncio

    mutex = asyncio.Lock()

    @app.middleware("http")
    async def serialize(request, call_next):
        async with mutex:
            return await call_next(request)

    @app.post("/auth/v1/token")
    def test_token():
        user = {
            "id": str(owner["id"]),
            "email": "owner@example.com",
            "aud": "authenticated",
            "role": "authenticated",
            "user_metadata": {},
            "app_metadata": {},
        }
        token = jwt.encode(
            dict(
                sub=user["id"],
                iss="http://127.0.0.1:8104/auth/v1",
                aud="authenticated",
                iat=int(time.time()),
                exp=int(time.time()) + 3600,
            ),
            key,
            algorithm="ES256",
            headers={"kid": "test"},
        )
        return dict(
            access_token=token,
            refresh_token="fixture",
            token_type="bearer",
            expires_in=3600,
            user=user,
        )

    return app


if __name__ == "__main__":
    uvicorn.run(preview(), host="127.0.0.1", port=8104, access_log=False)
