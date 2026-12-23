# BugTrack

A full-stack, multi-user bug and issue tracking application built with TypeScript, Next.js, Express, MongoDB, and Socket.IO—configured to run 100% locally at **$0**.

## Features by Phase
- **Phase 1 — Authentication:** Registration, Mailpit email verification, login/logout, opaque server-managed sessions (`__Host-bugtrack.sid`), CSRF/Origin checks, and encrypted email outbox.
- **Phase 3 & 3b — Workspaces, Projects & Invitations:** Workspace creation/settings, role-based access (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `VIEWER`), project CRUD/archive, Mailpit email invitations, Inbox accept/decline, member role management, and atomic last-`ADMIN` protection.
- **Phase 4 — Issues:** Atomic `PROJECT_KEY-N` issue key allocation in MongoDB transactions, CRUD/archive, workflow statuses (`OPEN`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`), manual `category` selection (DSD-006), integer `version` optimistic locking, search/filter/pagination, and activity history.
- **Phase 5 — Core UI:** Responsive dark-mode workspace dashboard, real MongoDB aggregation summary, and 4-column Kanban board with keyboard-accessible move controls.
- **Phase 6 — Collaboration:** Issue comments (plain text, soft delete, member-only `@mentions`), workspace notifications, Notification Bell, and single-process Socket.IO realtime updates (with disconnect on logout, expiry, and member removal).
- **Phase 7 — Attachments:** Local-disk file uploads (outside the repo), magic-byte + UTF-8 validation, extension matching, atomic workspace/issue quotas, and hardened `fetch`-and-Blob downloads (malware scanning deferred).
- **User Settings & Forgot Password:** Profile rename, password change (session rotation + revocation), email change (24h single-use token), account deactivation/anonymization (`DSD-024`), and forgot-password reset via `#reset=<token>` fragment.

## Tech Stack & Architecture
- **Monorepo:** `pnpm` workspaces (`apps/web`, `apps/api`, `packages/contracts`)
- **Frontend:** Next.js 16, React, TypeScript
- **Backend:** Express 5, TypeScript, Zod, Argon2id, Multer 2.5.0, Nodemailer, Socket.IO 4.8.4
- **Database:** MongoDB 9.0.9 (isolated local single-node replica set `rs0` on `127.0.0.1:27018`)
- **Local Email:** Mailpit (`127.0.0.1:1025` SMTP, `http://127.0.0.1:8025` UI)

## Security Design
- Opaque server-side sessions (`__Host-bugtrack.sid`, `HttpOnly`, `SameSite=Lax`, `Secure`), `X-CSRF-Token` validation, and strict `Origin` checks.
- Cross-workspace `404` concealment for non-members on all workspace, project, issue, comment, notification, and attachment routes.
- Rate limiting per user/IP (`express-rate-limit` with `ipKeyGenerator`).
- Plain-text rendering (no `dangerouslySetInnerHTML`), escaped regex search, and `Referrer-Policy: no-referrer` on reset pages.

## Test Strategy
- Integration tests (`vitest` + `supertest` + `socket.io-client`) run against unique `bugtrack_*_test_<uuid>` databases on `127.0.0.1:27018` and unique temp upload folders inside `os.tmpdir()`, dropping only their own test data.

## Windows Setup & Run Steps
1. **Prerequisites:** Node.js 24 LTS, `corepack enable`, MongoDB 9.x, and Mailpit.
2. **Install dependencies:**
   ```powershell
   corepack pnpm install
   ```
3. **Configure environment:** Copy `apps/api/.env.example` to `apps/api/.env` and set a random 32-byte base64 `AUTH_TOKEN_ENCRYPTION_KEY`.
4. **Start local services:**
   ```powershell
   corepack pnpm db:start
   corepack pnpm mailpit:start
   ```
5. **Run tests, typecheck, lint, and build:**
   ```powershell
   corepack pnpm test
   corepack pnpm typecheck
   corepack pnpm lint
   corepack pnpm build
   ```
6. **Start the app:**
   ```powershell
   corepack pnpm dev
   ```
   Open `http://127.0.0.1:3000` (Web) and `http://127.0.0.1:8025` (Mailpit).
