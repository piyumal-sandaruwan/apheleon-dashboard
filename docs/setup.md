# Supabase development setup

Use a dedicated testing project. Confirm its project reference and backup policy before applying DDL. Do not reset a shared project or reuse an unrelated profiles table.

## Connection and credentials

The frontend and backend examples list the required variables. Use the project HTTPS origin with no trailing slash for both Supabase URL fields. Set SUPABASE_JWKS_URL to that origin followed by /auth/v1/.well-known/jwks.json. Use a publishable key for both publishable variables. Use a project with asymmetric ES256 or RS256 signing. Legacy shared-secret verification is unsupported.

Set DATABASE_URL in backend/.env to the Session Pooler connection from the project dashboard. Substitute the restricted username and password. Use port 5432 for session mode. For example, the following shows a placeholder shape.

```text
postgresql://apheleon_api.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require
```

Percent-encode the password component exactly once, including reserved characters. SQLAlchemy parses the URL once and passes the URL object directly to Psycopg 3. TLS is required. Prefer sslmode=verify-full with a trusted sslrootcert where supported. Check the [Supabase connection documentation](https://supabase.com/docs/guides/database/connecting-to-postgres) and [JWT guidance](https://supabase.com/docs/guides/auth/jwts).

## Inspect and migrate

In a trusted administrative session on the designated development project, review existing schemas and grants first.

```sql
select table_schema, table_name from information_schema.tables
where table_schema in ('public','auth') order by 1,2;
select rolname, rolsuper, rolbypassrls from pg_roles where rolname='apheleon_api';
```

If the role is absent, provision it once. Assign a strong unique password using your secure database administration tool. Do not put passwords into source code, saved SQL snippets or command history.

```sql
create role apheleon_api login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema public to apheleon_api;
```

Use an administrative **development-only** database URL in the migration shell. Keep the restricted URL in backend/.env. The following reads the elevated URL without echoing it or writing it to your command history. The initial preflight checks auth.users, existing tables, sequence names and the runtime role. Resolve collisions by reviewing the schema with the database owner. Never drop existing tables to make the migration pass.

```powershell
Set-Location backend
$python = '.\.venv\Scripts\python.exe'
& $python -m alembic upgrade head --sql
$secure = Read-Host 'Development migration database URL' -AsSecureString
try {
  $env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $secure).Password
  & $python -m app.preflight
  if ($LASTEXITCODE -ne 0) { throw 'Review preflight before migration' }
  $env:ALLOW_DEV_MIGRATIONS = 'yes'
  & $python -m alembic upgrade head
  if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
} finally {
  Remove-Item Env:DATABASE_URL, Env:ALLOW_DEV_MIGRATIONS -ErrorAction SilentlyContinue
}
```

Run the initial preflight only before revision 0001. It intentionally rejects already-created objects. Online migration requires APP_ENV=development and explicit opt-in. The migration runs inside a transaction and enables RLS on business tables. It revokes direct anon and authenticated grants. The API role is trusted across the single workspace with more limited write access to profiles, audit and financial entries. API authorization is still required on every protected request. Keep this role separate from object ownership. Review inherited grants and any existing Supabase policies or security-definer functions before launch.

## Provision staff

Disable sign-ups and anonymous login in Supabase Auth. Configure the frontend origin and exact recovery redirect http://localhost:3000/reset. Create or invite the first identity through the Supabase Auth dashboard, confirm the email, then add its profile from a trusted SQL session. Replace the example with the actual verified address.

```sql
insert into public.profiles (id, name, email, role, active)
select id, 'Piyumal Sandaruwan', email, 'Owner', true
from auth.users
where lower(email)=lower('owner@example.com') and email_confirmed_at is not null;
```

Verify one row was inserted. Repeat with Admin or Employee for authorized staff. Deactivate access by setting active=false on that profile. There is no role field in the self-service settings schema. Verify the API returns 403 for unprovisioned users. Use MFA and strong password policies in the identity provider. Handle password recovery through the Supabase email flow.

## Private storage

Create a private bucket named apheleon-private. Optionally override STORAGE_BUCKET and set STORAGE_KEY in backend/.env to a server-side Supabase secret with Storage access. Restrict project access and rotate this credential independently. No direct browser bucket grants are needed. If not configured, uploads return an explicit service error. JPEG, PNG and WebP uploads are decoded, size checked and re-encoded to WebP. The newest image attached to a published website record may become public. Keep confidential images on client, project or order records only. Unpublishing a listing cannot secure its independent website URL.

## Optional development records

Use only an empty, isolated development dataset with an active Owner. This opt-in operation inserts fictional data in one transaction. It refuses a nonempty workspace. It never creates Auth users.

```powershell
Set-Location backend
$env:ENABLE_DEV_SEED='INSERT_FICTIONAL_DATA'
try { .\.venv\Scripts\python.exe -m app.seed }
finally { Remove-Item Env:ENABLE_DEV_SEED }
```

The seed includes 15 clients, 20 inquiries, 12 leads, 15 orders, 10 projects, 30 tasks, eight demos, ten invoices, related payments, expenses and services. Do not use this command on production.
