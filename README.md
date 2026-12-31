# BugTrack

[![CI](https://github.com/sillajayaprakash/Bigfix/actions/workflows/ci.yml/badge.svg)](https://github.com/sillajayaprakash/Bigfix/actions/workflows/ci.yml)

BugTrack is a multi-workspace issue tracker with role-based access control, real-time collaboration, strict workspace isolation, and Groq-powered AI debugging assistance.

- **Live Demo:** https://bugtrack-web.vercel.app/
- **Deployment Stack:** Vercel (Next.js frontend) · Render (Express + Socket.IO API) · MongoDB Atlas · Groq AI · Cloudflare R2 · Brevo HTTP API

## Features

- **Authentication & Account Security**
  - Email/password registration and sign-in with Argon2 password hashing
  - Email verification and forgot/reset password flows via local Mailpit (URL fragment `#reset=` delivery, encrypted email outbox)
  - Cookie-based sessions (`__Host-bugtrack.sid`) with CSRF protection and Origin validation
  - Account settings: profile update, password change (with session rotation & other-session revocation), email change confirmation, and account deactivation/anonymization
- **Workspaces, Projects & Members**
  - Multi-workspace support with `ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, and `VIEWER` roles
  - Workspace invitations via Mailpit, inbox accept/decline, role management, member removal/leave, and atomic last-ADMIN protection
  - Project creation, editing, archiving, and compact project details
- **Issues & Views**
  - Atomic issue key allocation (e.g. `WEB-1`), optimistic concurrency (`version` counter), manual category selection, and activity history
  - List view, keyboard-accessible Kanban board, and workspace Dashboard summary counts
- **Real-Time Collaboration**
  - Issue comments with member mentions, soft delete, and per-user rate limiting
  - Notification bell with unread count and real-time updates over Socket.IO
- **File Attachments**
  - Local-disk storage outside the repository with magic-byte / UTF-8 validation, atomic workspace & issue quota reservation, and safe download headers
- **AI-Assisted Debugging (Local $0 Ollama)**
  - **AI Analysis (`POST .../ai-analyze`):** Generates issue summary, explicit-fact evidence, missing-information diagnostic questions, unverified root-cause hypotheses with verification steps, diagnostic actions vs. conditional fixes, suggested test cases, and subjective confidence reasoning using local Ollama (`qwen3.5:4b`)
  - **Reproduction-Step Drafts (`POST .../repro-draft`):** Generates editable numbered reproduction steps via local Ollama with automatic Free Rules fallback

## Tech Stack

- **Frontend:** Next.js 16, React 19, TypeScript, CSS Modules
- **Backend:** Express, TypeScript, MongoDB 8.0 (replica set on port `27018` for multi-document transactions), Socket.IO 4.8.4, Multer 2.5.0
- **Shared Contracts:** `@bugtrack/contracts` (`zod` schemas & shared types)
- **Local AI:** Ollama (`http://127.0.0.1:11434`, default model `qwen3.5:4b`) with Free Rules fallback
- **Testing:** Vitest, React Testing Library (`jsdom`), Supertest
- **Local Email:** Mailpit (SMTP on `127.0.0.1:1025`, UI on `http://127.0.0.1:8025`)

## Local Setup (Windows PowerShell)

### Prerequisites
- Node.js 24 (`>=24 <25`) with Corepack enabled (`corepack enable`)
- MongoDB 8.0 (configured as a local replica set `rs0` on `127.0.0.1:27018`)
- Mailpit (local SMTP & web inbox)
- Ollama (optional for AI Analysis; Free Rules fallback works without it)

### Step-by-Step

1. **Install dependencies:**
   ```powershell
   corepack pnpm install
   ```

2. **Configure environment variables (optional):**
   Copy `apps/api/.env.example` to `apps/api/.env` and add the optional local Ollama variables if you want to customize them:
   - `OLLAMA_BASE_URL=http://127.0.0.1:11434`
   - `OLLAMA_MODEL=qwen3.5:4b`
   - `OLLAMA_TIMEOUT_MS=120000`
   - `ATTACHMENT_STORAGE=local` (set to `r2` with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME` for Cloudflare R2)
   - `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false` for local Mailpit (or `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `MAIL_FROM` for production Brevo HTTP API over HTTPS)

3. **Start local MongoDB (port 27018) and Mailpit (ports 1025 / 8025):**
   ```powershell
   corepack pnpm db:start
   corepack pnpm mailpit:start
   ```

4. **Pull the local AI model (for AI Analysis):**
   ```powershell
   ollama pull qwen3.5:4b
   ```

5. **Run the web app and API in development:**
   ```powershell
   corepack pnpm dev
   ```
   - Web app: `http://127.0.0.1:3000`
   - API: `http://127.0.0.1:4000`
   - Mailpit inbox: `http://127.0.0.1:8025`

## Troubleshooting

- **API tests fail with `MongoNetworkError: connect ETIMEDOUT 127.0.0.1:27018`:** Ensure the local MongoDB replica set is running (`corepack pnpm db:start`) before running `corepack pnpm test`.
- **Registration or password-reset emails do not arrive:** Start Mailpit (`corepack pnpm mailpit:start`) and open `http://127.0.0.1:8025`.
- **AI Analysis returns `503 AI_UNAVAILABLE`:** Start Ollama (`ollama serve`) and ensure `ollama pull qwen3.5:4b` has completed.
- **Port `4000` or `3000` already in use:** Stop the existing dev server (`Ctrl+C`) before starting a new one.

## Running Tests & Checks

Ensure local MongoDB (`corepack pnpm db:start`) is running for the API integration tests:

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm build
```

## Original Idea vs. What Is Built

| Area | Original Idea | What Is Built | Status |
| :--- | :--- | :--- | :--- |
| AI Analysis | OpenAI / LLM | Local Ollama (`qwen3.5:4b`) with strict Zod validation & unverified-hypothesis guardrails | Built ($0 local) |
| AI Categorization | OpenAI / LLM | Client-side keyword rules (`"Suggested by keyword rules"`); manual choice required | Built without AI |
| Duplicate Detection | AI / semantic | Project-scoped MongoDB text index (`$text` on title & description, limit 5) | Built without AI |
| Reproduction Steps | AI-generated | Editable draft generator (`POST .../repro-draft`, local Ollama or free rules) | Built ($0 local) |
| Background Jobs | Redis / BullMQ | MongoDB-backed encrypted `outbox_events` (Redis is not used) | Replaced ($0 local) |
| File Storage | AWS S3 | Local disk outside repo with magic-byte/UTF-8 validation & atomic quotas (AWS S3 is not used) | Replaced ($0 local) |
| Paid Cloud AI | OpenAI API | Replaced with free local Ollama (`qwen3.5:4b`) | Replaced ($0 local) |

## Known Limitations

- **Malware scanning:** Deferred for uploaded attachments; files are validated by magic bytes / UTF-8 checks and served with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **Cloud hosting:** Deferred; configured for local `127.0.0.1` execution.

## Deferred Features

- **AI categorization:** Deferred; manual category selection is required when creating/editing issues.
- **Cloud hosting:** Deferred; BugTrack is configured for local `$0` execution (`127.0.0.1`).
- **Malware scanning:** Deferred for uploaded attachments; files are validated by magic bytes / UTF-8 checks and served with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

## Screenshots

**Projects & Issue List**
![Projects and Issue List](docs/screenshots/projects.png)

**Kanban Board**
![Kanban Board](docs/screenshots/kanban.png)

**Dashboard**
![Workspace Dashboard](docs/screenshots/dashboard.png)

**Create Issue Form**
![Create Issue Form](docs/screenshots/create-issue.png)

**Workspace & Projects**
![Workspace and Projects](docs/screenshots/workspace-projects.png)

**All Issues**
![All Issues](docs/screenshots/all-issues.png)

**My Issues**
![My Issues](docs/screenshots/my-issues.png)

**Inbox**
![Inbox](docs/screenshots/inbox.png)

**Releases**
![Releases](docs/screenshots/releases.png)

**Members**
![Members](docs/screenshots/members.png)

**Invitations**
![Invitations](docs/screenshots/invitations.png)

**Account Settings**
![Account Settings](docs/screenshots/account-settings.png)
