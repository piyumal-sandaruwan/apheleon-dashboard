from alembic import op
from app.schema_v1 import metadata, sequences

revision = "0001"
down_revision = None


def upgrade():
    from alembic import context

    if not context.is_offline_mode():
        from app.preflight import check

        check(op.get_bind())
    op.execute("SET LOCAL search_path TO public")
    metadata.create_all(op.get_bind(), checkfirst=False)
    op.execute(
        "ALTER TABLE profiles ADD CONSTRAINT profiles_auth_fk FOREIGN KEY(id) REFERENCES auth.users(id)"
    )
    for t in metadata.tables:
        op.execute(f'ALTER TABLE "{t}" ENABLE ROW LEVEL SECURITY')
        op.execute(f'REVOKE ALL ON "{t}" FROM PUBLIC, anon, authenticated')
        op.execute(f'GRANT SELECT, INSERT, UPDATE ON "{t}" TO apheleon_api')
        op.execute(
            f'CREATE POLICY api_only ON "{t}" TO apheleon_api USING (true) WITH CHECK (true)'
        )
    op.execute(
        "REVOKE INSERT, UPDATE ON profiles, activity_logs, order_history, payments, invoices, invoice_items FROM apheleon_api"
    )
    op.execute(
        "GRANT INSERT ON activity_logs, order_history, payments, invoices, invoice_items TO apheleon_api"
    )
    op.execute("GRANT UPDATE (name,updated_at) ON profiles TO apheleon_api")
    op.execute("GRANT DELETE ON order_items, request_limits TO apheleon_api")
    for seq in sequences.values():
        op.execute(
            f"REVOKE ALL ON SEQUENCE {seq.name} FROM PUBLIC, anon, authenticated"
        )
        op.execute(f"GRANT USAGE ON SEQUENCE {seq.name} TO apheleon_api")
    op.execute("REVOKE ALL ON apheleon_version FROM PUBLIC, anon, authenticated")


def downgrade():
    raise RuntimeError("Forward only. Restore from a reviewed backup.")
