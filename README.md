# Apheleon OS

Internal business workspace for one studio. The Next.js UI and FastAPI service have independent dependency sets and deployment boundaries. The browser talks to Supabase Auth and the versioned API. PostgreSQL and private object storage are accessed from FastAPI only.

- [Database, authentication and owner setup](docs/setup.md)
- [API reference and business rules](docs/api.md)
- [Data model](docs/database.md)
- [Test workflow and release checks](docs/testing.md)

## Windows setup

Use PowerShell from the repository root, Node 20.19+ or a compatible newer LTS, Python 3.14, and a designated Supabase development project. No local PostgreSQL installation is required.

```powershell
Set-Location backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
if (!(Test-Path .env)) { Copy-Item .env.example .env }
Set-Location ../frontend
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Fill in the two files locally. Follow [setup](docs/setup.md) to inspect the schema, provision the restricted runtime role, apply the forward-only migration and create the first owner. Keep database, signing and privileged storage secrets out of Git and out of all NEXT_PUBLIC variables. The API refuses incomplete configuration. The UI shows setup guidance if its public settings are absent. No sample records are loaded automatically.

## Run locally

Start two PowerShell terminals from the repository root.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:build --factory --reload --host 127.0.0.1 --port 8000 --no-access-log
```

```powershell
Set-Location frontend
npm run dev
```

Open [Apheleon OS](http://localhost:3000). Check [API health](http://localhost:8000/api/v1/health), [database health](http://localhost:8000/api/v1/health/database) and [OpenAPI documentation](http://localhost:8000/docs). Use localhost consistently to match the configured CORS origin.

## Structure

| Directory | Responsibility |
| --- | --- |
| frontend/src/app | App Router entry and theme |
| frontend/src | Session, sidebar, charts, record views and forms |
| frontend/src/lib | Typed API adapter, query invalidation, module metadata and dialog state |
| frontend/src/ui | Customized [shadcn/ui](https://ui.shadcn.com/blocks/dashboard) and [React Bits](https://reactbits.dev/) components |
| backend/app | Configuration, verification, authorization, transactions, schema, reporting, files and PDFs |
| backend/migrations | Alembic history with a separate version table |
| backend/tests and frontend/tests | Disposable local fixtures and regression checks |

## Production preparation

Build the frontend with the final public URLs and publishable key available at build time. Run the backend as a separate service using the restricted application role. Set APP_ENV=production with HTTPS origins, trusted proxy rules, external rate limits, backups, monitoring and a reviewed migration process. Never expose the fixture processes. Do not bundle the tests, .env files or .qa in release images.

```powershell
Set-Location frontend
npm run typecheck
npm run lint
npm run build
npm start
```

## Current boundaries

The workspace is single-business. Owner and Admin have operational access. Account provisioning and role changes stay in the Supabase administration workflow. Employees can read all projects and manage tasks. Billing supports one full invoice per order, partial payments and refunds. Billing does not implement tax rules, live collection or exchange rates. Business display preferences are per profile. The UI loads authorized collections and paginates locally, so large installations should move pagination and search to indexed server queries. Attachment uploads currently accept images only. The public website is a separate consumer and is not modified by this repository.

Third-party UI source is covered by the [shadcn license](docs/ui-LICENSE.txt) and [React Bits license](docs/react-bits-LICENSE.txt). The Apheleon brand mark is supplied by the business.
