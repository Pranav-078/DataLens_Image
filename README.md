# DataLens

DataLens is a multi-table CSV data quality and schema intelligence application. The active application is maintained in one repository structure: React frontend, Node.js API, Python profiling engine, PostgreSQL metadata store and evaluation assets.

## Repository structure

```text
DataLens/
├── frontend/                 # React + Vite user interface
├── backend/
│   ├── node-api/             # Express + TypeScript API, Prisma and PostgreSQL
│   └── python-engine/        # FastAPI profiler and relationship inference
├── data/                     # Data generators
├── fixtures/                 # Sample CSV versions and ground-truth fixtures
├── docs/                     # Architecture and technical documentation
├── evaluation/               # Detector evaluation harness and tests
├── docker-compose.yml
├── Makefile
└── .env.example
```

## Technology

- Frontend: React, Vite, React Router, Axios and Lucide
- API: Node.js, Express, TypeScript and Prisma
- Profiling: Python, FastAPI, pandas and the DataSage profiler
- Database: PostgreSQL with pgvector
- AI: Gemini, PostgreSQL pgvector, PostgreSQL full-text search and hybrid RAG
- Local orchestration: Docker Compose

## Run the application locally

### 1. Configure the environment

On Windows PowerShell, from the repository root:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Only copy the example on the first setup; do not overwrite an existing `.env` containing your local secrets or settings.

The defaults are aligned:
- PostgreSQL user: `datasage`
- PostgreSQL password: `datasage_local_dev_only`
- Database: `datasage`
- Compose database URL: `postgresql://datasage:datasage_local_dev_only@db:5432/datasage?schema=public`

**Keep `POSTGRES_PASSWORD` and the password inside `DATABASE_URL` identical.** The API and migration service run inside Compose and must use `db:5432`; they must not use `localhost`.

If you already have a root `.env` from an earlier checkout, edit it rather than replacing it. Set `POSTGRES_PASSWORD=datasage_local_dev_only` and update `DATABASE_URL` to the matching value shown above.

The host ports are configurable and default to:
- PostgreSQL: `localhost:5433` → container `5432`
- Node API: `localhost:8003` → container `8000`
- Python profiler: `localhost:8004` → container `8001`
- React/Vite: `http://localhost:5173`

If one of these host ports is already occupied, change its corresponding `*_HOST_PORT` value in `.env`. If you change `API_HOST_PORT`, also set `VITE_API_PROXY_TARGET` in the frontend terminal to `http://localhost:<your-api-host-port>`.

To enable account registration and sign-in, update the root `.env`:

```dotenv
AUTH_ENABLED=true
AUTH_ALLOW_REGISTRATION=true
AUTH_COOKIE_SECRET=<random-secret-at-least-32-characters>
```

Generate a private secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Keep the secret in your local `.env`; never commit or share it. Authentication is disabled by default in the sample environment. See [docs/authentication.md](docs/authentication.md) for details.

Set `GEMINI_API_KEY` in the root `.env` only when you want to use document indexing and AI chat. Do not put the Gemini key in a frontend environment variable.

### 2. Start the complete backend stack

From the repository root:

```powershell
docker compose up --build -d
```

The local Compose file now runs the Prisma migration service automatically after PostgreSQL is healthy and before the Node API starts. You do not need to run `npx prisma migrate deploy` manually.

Check containers:

```powershell
docker compose ps
docker compose logs --tail 100 migrate
docker compose logs --tail 100 api
```

Check API liveness and readiness:

```powershell
Invoke-RestMethod http://localhost:8003/health
Invoke-RestMethod http://localhost:8003/health/ready
```

Readiness must report `status: ready`, `database: ok` and `pgvector: ok`.

### 3. Start the React frontend

Open a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` requests to the Node API at `http://localhost:8003` by default.

### 4. Stop the local stack

```powershell
docker compose down
```

This stops the containers but preserves the database and uploaded-file volumes. **Do not add `-v` unless you intentionally want to delete local database and uploaded data.**

## Main application capabilities

- Multi-file CSV upload, validation and profiling.
- Optional image ZIP analysis for corrupt images, low resolution, blur heuristics, exact duplicates and visually similar images. Image-analysis reports are currently separate from CSV dataset version history.
- Column statistics, data quality issues and quality scoring.
- Dataset version history and structural schema-drift comparison.
- Cross-table relationship inference with confidence, overlap and orphan evidence.
- Relationship Graph View, Table View and an evidence inspector.
- Account registration and sign-in with hashed passwords and signed HttpOnly session cookies when authentication is enabled.
- A private default workspace for each newly registered account.
- Project-scoped document indexing and AI chat using hybrid vector and keyword retrieval, optional reranking, read-only dataset tools and source citations.

## Frontend-to-backend flow

- API readiness: `GET /health/ready`
- CSV upload and profiling: `POST /uploads/validate` (multipart field `files`, with the signed-in user's workspace `projectId`)
- Image archive analysis: `POST /images/analyze` (multipart field `archive`, one ZIP file; Node API forwards it to the private Python image analyzer)
- Project metadata: `GET /projects/:projectId` and `GET /projects/:projectId/versions`
- Version data: tables, issues, relationships and quality score endpoints under `/projects/:projectId/versions/:versionId`
- Knowledge document indexing: `POST /projects/:projectId/knowledge`
- AI chat: `POST /projects/:projectId/ai/chat` or `POST /projects/:projectId/ai/chat/stream`
- Node orchestrates persistence and calls the Python profiler at `POST /internal/profile/tables`. Python performs profiling and relationship inference; Node persists the returned results in PostgreSQL.

## Current limitations and production considerations

- A dedicated project-management interface for creating, renaming and transferring multiple projects is not currently available. Registration creates a default personal workspace.
- Existing projects created before account registration remain unowned legacy projects. They are not automatically assigned to the first registered user; see [docs/authentication.md](docs/authentication.md).
- The frontend stores the active project and dataset-version selection in browser local storage. These IDs are not authorization credentials; the API must enforce authentication and project ownership on every protected request.
- Email verification, password reset/recovery, multi-factor authentication, organization roles, invitations and audit-log screens are not implemented.
- The current IP-based authentication limiter is held in API process memory and resets when the API restarts. A shared rate-limit store is needed for multi-instance deployments.
- Production deployment requires HTTPS, secure cookie settings, monitoring, a shared rate limiter where applicable, and a security review. Do not expose the local preview mode with `AUTH_ENABLED=false` to the public internet.
- RAG citations and similarity scores are evidence aids, not guarantees of correctness. Verify important conclusions against the source documents and dataset.

## Tests and maintenance

From the repository root:

```bash
make test
make typecheck
```

For Node API tests and build checks:

```bash
cd backend/node-api
npm test
npm run build
```

See [docs/architecture.md](docs/architecture.md), [docs/authentication.md](docs/authentication.md) and [backend/node-api/src/modules/ai/README.md](backend/node-api/src/modules/ai/README.md) for architecture, account security and RAG implementation details.


## Production deployment

A hardened production-only Compose stack, reverse-proxy configuration, restricted runtime database role and deployment runbook are maintained separately from the local development stack. See [docs/production-deployment.md](docs/production-deployment.md) and [`.env.production.example`](.env.production.example). Do not expose the development Compose file to the public internet.
