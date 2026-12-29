# Verification

The production app has no test mode that silently replaces failed database calls. Tests explicitly substitute disposable in-memory SQL fixtures. They do not create a local PostgreSQL server, connect to shared cloud data or seed Supabase. Generated JWT keys are temporary and used only by test processes.

## API and migration checks

Run in PowerShell from the repository root after dependency installation.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
```

Offline generation checks PostgreSQL DDL compilation. It cannot confirm live privileges, RLS, locking, real token rotation or Storage. In a designated development project complete setup, verify both health routes, sign in with a real authorized user, check an inactive account, test Storage upload and unpublication, and exercise concurrent transactions before production use. Do not point destructive tests at a shared database.

## Browser checks

Requires installed Google Chrome and Python virtual environment in backend/.venv. This uses reserved loopback ports 3104 and 8104. The disposable API fixture includes a test-only token issuer and synthetic records. Never expose it on another interface. Run from a fresh PowerShell window with no inherited public configuration. The browser runner blocks external requests. It writes screenshots under the ignored .qa folder.

```powershell
Set-Location frontend
npm run typecheck
npm run lint
try {
  $env:NEXT_PUBLIC_API_URL='http://127.0.0.1:8104/api/v1'
  $env:NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:8104'
  $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='fixture'
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Fixture build failed' }
  node tests/browser.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Browser checks failed' }
} finally {
  Remove-Item Env:NEXT_PUBLIC_API_URL,Env:NEXT_PUBLIC_SUPABASE_URL,Env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY -ErrorAction SilentlyContinue
  npm run build
}
```

The final build replaces the test configuration with normal local settings. Never distribute the fixture build. The suite exercises owner sign-in through a local Auth-compatible fixture, public submission, conversion, order with advance, project, task, invoice, revenue update, navigation, client entry, search, board and calendar rendering, mobile drawer and viewport overflow. The API tests separately verify signing claims, permissions, validation, financial rollback, currency isolation, privacy and rate limits. Testing does not replace accessibility, penetration or load review.
