from functools import lru_cache

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from .config import config


@lru_cache
def engine():
    return create_engine(
        config().db_url(),
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": 6, "prepare_threshold": None},
    )


def session():
    with Session(engine(), expire_on_commit=False) as db:
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
