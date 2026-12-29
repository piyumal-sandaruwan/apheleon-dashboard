from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from .config import config
from .db import session
from .schema_v1 import profiles, resources


@lru_cache
def jwks():
    return jwt.PyJWKClient(config().supabase_jwks_url, timeout=5)


def verify(token):
    key = jwks().get_signing_key_from_jwt(token).key
    return jwt.decode(
        token,
        key,
        algorithms=["RS256", "ES256"],
        issuer=config().supabase_url + "/auth/v1",
        audience="authenticated",
        options={"require": ["exp", "sub", "iat", "aud", "iss"]},
    )


def actor(
    creds: HTTPAuthorizationCredentials = Depends(HTTPBearer(auto_error=False)),
    db=Depends(session, scope="function"),
):
    try:
        if not creds:
            raise ValueError()
        uid = UUID(verify(creds.credentials)["sub"])
    except Exception:
        raise HTTPException(401, "Sign in again") from None
    profile = (
        db.execute(
            select(profiles).where(
                profiles.c.id == uid, profiles.c.active, ~profiles.c.archived
            )
        )
        .mappings()
        .first()
    )
    if not profile:
        raise HTTPException(403, "Account not provisioned or inactive")
    return dict(profile)


def allowed(user):
    return [
        k
        for k in resources
        if user["role"] != "Employee" or k in ("projects", "tasks", "notifications")
    ]


def authorize(user, kind, write=False):
    if kind not in allowed(user) or (
        write and user["role"] == "Employee" and kind not in ("tasks", "notifications")
    ):
        raise HTTPException(403, "Permission denied")
