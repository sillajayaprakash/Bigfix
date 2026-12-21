# BugTrack — Vibe-Coding Project Blueprint

**Status:** Local Phase 1 implementation is authorized; the rest of the project remains in planning/design.

This repository blueprint is the source of truth for product scope, architecture, design handoff, implementation rules, quality gates, and project progress.

## Selected decisions

- Separate frontend and backend.
- pnpm monorepo.
- Next.js + TypeScript frontend.
- Node.js + Express + TypeScript backend.
- MongoDB Atlas + Mongoose.
- Email/password authentication with opaque server-side sessions.
- Socket.io for real-time collaboration.
- Redis + BullMQ for caching and background jobs.
- AWS S3 for private file storage.
- OpenAI API for AI-assisted issue categorization.
- Vercel frontend; AWS-hosted persistent API and worker; MongoDB Atlas database.
- MVP-first delivery.

## Before coding

1. Read `AGENTS.md`.
2. Read `project-docs/01-product/PROJECT_OVERVIEW.md` and `PRD.md`.
3. Read the architecture documents relevant to the task.
4. Complete the Stitch design handoff using `project-docs/03-design/`.
5. Break the work into tasks in `project-docs/07-project-control/TASK_TRACKER.md`.
6. Follow the scope in `project-docs/02-architecture/PHASE_1_LOCAL_AUTH_PLAN.md`; no phase beyond local authentication is authorized.

## Phase 1 local workspace

Prerequisites: Node.js 24.x and Corepack. The workspace pins pnpm 12.30.1 through Corepack. Local database setup requires MongoDB Server 9.0.9 and `mongosh`. Mailpit is installed as a user-local binary from its official GitHub release; it is not added to PATH or installed system-wide.

```powershell
corepack pnpm install
corepack pnpm mailpit:install # first setup only; verifies the official release SHA-256
Copy-Item apps\api\.env.example apps\api\.env
$key = node -p "require('node:crypto').randomBytes(32).toString('base64')"
$envFile = Get-Content apps\api\.env -Raw
$envFile = $envFile.Replace("replace-with-a-generated-32-byte-base64-key", $key)
Set-Content apps\api\.env -Value $envFile -NoNewline
corepack pnpm db:start
corepack pnpm db:status
corepack pnpm mailpit:start
corepack pnpm mailpit:status
corepack pnpm dev
```

BugTrack runs MongoDB as a loopback-only single-node replica set on `127.0.0.1:27018`, using its own data directory under `%LOCALAPPDATA%\BugTrack\MongoDB\9.0.9-rs0`. The existing standalone service on port `27017` is left untouched. The local development URI is `mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0`. Stop only the BugTrack instance with `corepack pnpm db:stop`.

Mailpit listens only on `127.0.0.1`: its inbox UI/API is at `http://127.0.0.1:8025`, and its SMTP listener is at port `1025`. The API's local `.env` uses this SMTP endpoint; messages are captured locally and are not forwarded. `mailpit:status` confirms both listeners are loopback-only. `mailpit:stop` stops only the managed Mailpit process and deletes its local captured-message database.

The API listens at `http://127.0.0.1:4000`; its liveness check is `http://127.0.0.1:4000/health/live`. The web app listens at `http://127.0.0.1:3000`. Auth endpoints are under `/api/v1/auth`; registration stores verification messages in the encrypted MongoDB outbox and the local worker delivers them to Mailpit.

To check the email-verification flow, open the web app, register a non-sensitive demo identity, then open the matching message in Mailpit at `http://127.0.0.1:8025` and follow its verification link. Return to the app to sign in and use **Sign out**. Verification links expire after 24 hours and work once only.

Stop the web/API processes with Ctrl+C in the development terminal, then stop local services:

```powershell
corepack pnpm mailpit:stop
corepack pnpm db:stop
```

Mailpit v1.35.1 is installed from the official [GitHub release](https://github.com/axllent/mailpit/releases/tag/v1.35.1); the installer verifies archive SHA-256 `9d2c3cff5066130b4ec441a6d4e8bc53bc291ad9eaaab640ae120f912d708d27` before extraction.

Run checks from the repository root:

```powershell
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm build
```

The API integration tests require the local database to be running with `corepack pnpm db:start`; they use a temporary, uniquely named test database and drop it after the run.

The local UI supports registration, email verification, login, current-session restoration, and logout. Do not connect this local workspace to Atlas.

## Documentation map

- `project-docs/01-product/`: product requirements and user workflows.
- `project-docs/02-architecture/`: technical design and contracts.
- `project-docs/03-design/`: Stitch handoff and UI rules.
- `project-docs/04-development/`: engineering process and completion rules.
- `project-docs/05-quality/`: tests, acceptance criteria and security.
- `project-docs/06-deployment/`: deployment and operations.
- `project-docs/07-project-control/`: status, tasks, decisions and continuity.

When a decision changes, update the relevant specification and `DECISION_LOG.md`. Do not silently diverge from this blueprint.
