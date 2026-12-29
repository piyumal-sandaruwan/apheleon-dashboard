from alembic import context
from app.schema_v1 import metadata
from app.db import engine

if context.is_offline_mode():
    context.configure(
        url="postgresql+psycopg://",
        target_metadata=metadata,
        literal_binds=True,
        version_table="apheleon_version",
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    from app.config import config
    import os

    if config().app_env != "development" or os.getenv("ALLOW_DEV_MIGRATIONS") != "yes":
        raise RuntimeError(
            "Use the reviewed development migration workflow in README.md"
        )
    with engine().connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=metadata,
            version_table="apheleon_version",
        )
        with context.begin_transaction():
            context.run_migrations()
