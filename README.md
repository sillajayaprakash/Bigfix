# BugTrack

[![CI](https://github.com/sillajayaprakash/Bigfix/actions/workflows/ci.yml/badge.svg)](https://github.com/sillajayaprakash/Bigfix/actions/workflows/ci.yml)

BugTrack is a local-first, multi-workspace issue tracker with role-based access control, real-time collaboration, and strict workspace isolation.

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

## Tech Stack

- **Frontend:** Next.js 16, React 19, TypeScript, CSS Modules
- **Backend:** Express, TypeScript, MongoDB 8.0 (replica set for multi-document transactions), Socket.IO 4.8.4, Multer 2.5.0
- **Shared Contracts:** `@bugtrack/contracts` (`zod` schemas & shared types)
- **Testing:** Vitest, React Testing Library (`jsdom`), Supertest
- **Local Email:** Mailpit (SMTP on `127.0.0.1:1025`, UI on `http://127.0.0.1:8025`)

## Local Setup

1. **Install dependencies:**
   ```bash
   corepack pnpm install
   ```

2. **Start local MongoDB (port 27018) and Mailpit:**
   ```bash
   corepack pnpm db:start
   corepack pnpm mailpit:start
   ```

3. **Run the web app and API in development:**
   ```bash
   corepack pnpm dev
   ```
   - Web app: `http://127.0.0.1:3000`
   - API: `http://127.0.0.1:4000`
   - Mailpit inbox: `http://127.0.0.1:8025`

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
| AI Categorization | OpenAI / LLM | Client-side keyword rules (`"Suggested by keyword rules"`); manual choice required | Built without AI |
| Duplicate Detection | AI / semantic | Project-scoped MongoDB text index (`$text` on title & description, limit 5) | Built without AI |
| Reproduction Steps | AI-generated | Editable draft generator (`POST .../repro-draft`, optional OpenAI or free rules) | Built (manual approval) |
| Background Jobs | Redis / BullMQ | MongoDB-backed encrypted `outbox_events` (Redis is not used) | Replaced ($0 local) |
| File Storage | AWS S3 | Local disk outside repo with magic-byte/UTF-8 validation & atomic quotas (AWS S3 is not used) | Replaced ($0 local) |
| OpenAI Integration | Paid API | Not used | Deferred ($0 rule) |

## Known Limitations

- **Malware scanning:** Deferred for uploaded attachments; files are validated by magic bytes / UTF-8 checks and served with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **AI features:** Deferred (`$0` local rule).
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
