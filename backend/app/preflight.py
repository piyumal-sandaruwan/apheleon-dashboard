"""Read-only inspection for a designated Supabase development database."""

from sqlalchemy import inspect, text
from .db import engine
from .schema_v1 import tables, sequences
from .config import config


def check(connection):
    inspect_db = inspect(connection)
    names = set(inspect_db.get_table_names(schema="public")) | set(
        inspect_db.get_view_names(schema="public")
    )
    conflicts = names.intersection(tables)
    duplicates = set(inspect_db.get_sequence_names(schema="public")).intersection(
        seq.name for seq in sequences.values()
    )
    if conflicts or duplicates:
        raise RuntimeError(
            "Existing objects conflict with initial migration. Stop and review: "
            + ", ".join(sorted(conflicts | duplicates))
        )
    if not inspect_db.has_table("users", schema="auth"):
        raise RuntimeError("Missing Supabase auth.users")
    if not connection.scalar(
        text(
            "select exists(select 1 from pg_roles where rolname='apheleon_api' and not rolsuper and not rolbypassrls)"
        )
    ):
        raise RuntimeError("Provision the restricted apheleon_api role first")


if __name__ == "__main__":
    try:
        if config().app_env != "development":
            raise SystemExit("Only development inspection is supported")
        with engine().connect() as connection:
            connection.execute(text("SET TRANSACTION READ ONLY"))
            check(connection)
            print("Initial migration preflight passed. No database changes made.")
    except RuntimeError as exc:
        raise SystemExit(str(exc)) from None
    except Exception:
        raise SystemExit(
            "Database inspection failed. Check your development connection and privileges."
        ) from None
