# Changelog

Track notable product, architecture, and documentation changes.

## 2026-12-25 — Stage 6 Hardening, Docs & Final Check
- Ran `corepack pnpm audit` (0 known vulnerabilities).
- Verified 5 consecutive API test runs (10 files, 42 tests each) and 3 consecutive web test runs (4 files, 11 tests each) with 0 flaky tests.
- Updated `README.md` with Original Idea vs. What Is Built table and Known Limitations; refreshed `docs/SCREENSHOTS.md` and `docs/DEMO_SCRIPT.md`.

## 2026-12-25 — Stage 5 Duplicate & Keyword Category Suggestions (Not AI)
- Added `issues_text_title_description` text index (`collections.ts`) and `GET /api/v1/workspaces/:workspaceId/projects/:projectId/issues/duplicates` (`router.ts`, `issues.integration.test.ts`) returning up to 5 project-scoped matches.
- Added `suggestCategoryByKeywords()` (`keyword-category-rules.ts`, `issues-panel.tsx`, `issues-panel.test.tsx`) showing `"Suggested by keyword rules"` while keeping manual category selection required.

## 2026-12-25 — Stage 4 Release History
- Added release contracts, `ReleaseDocument`, `fixedInReleaseId` on `IssueDocument`, and workspace-scoped release routes (`releases/router.ts`, `releases.integration.test.ts`).
- Added `Releases` sidebar section and `ReleasesPanel` (`releases-panel.tsx`, `releases-panel.test.tsx`) with create/release/discard controls for `ADMIN` and `PROJECT_MANAGER`.

## 2026-12-25 — Stage 3 Workspace-Wide List, Top Bar & Dashboard Chart
- Added `GET /api/v1/workspaces/:workspaceId/dashboard/activity?days=14` (`7`/`14`/`30` days, non-member `404`, excludes archived issues/projects).
- Added `All Issues` workspace-wide table (`all-issues-panel.tsx`), top-bar workspace search & `+ Create Issue` shortcut (`workspace-dashboard.tsx`), and 14-day SVG bar chart with text alternative (`issues-panel.tsx`).

## 2026-12-25 — Stage 2 Inbox and My Issues
- Added `GET /api/v1/workspaces/:workspaceId/issues` (`assigneeId=me`, escaped search, limit max 100, archived project exclusion, `"Deleted user"` display, non-member `404`).
- Added unified `Inbox` (`inbox-panel.tsx`) and `My Issues` (`my-issues-panel.tsx`) sidebar sections with summary cards, empty/error states, and tests.

## 2026-12-25 — Stage 1 Loose Ends
- Updated pending-invitation sidebar badge on accept/decline (`members-panel.tsx`, `workspace-dashboard.tsx`, `workspace-dashboard.test.tsx`).
- Moved email verification links from `?token=` to `#verify=<token>` with `history.replaceState` (`outbox.ts`, `page.tsx`, `auth.integration.test.ts`).
- Hardened `.github/workflows/ci.yml` with `permissions: contents: read`, Node 24, and full commit SHA pins.
- Verified `buildApp` `uploadDir` option, Socket.IO `comment:created` E2E test, and `docs/screenshots/` PII check.

## 2026-12-24 — Password reset screen fix and UI polish
- Isolated the password reset screen from login/register, added `hashchange` support, confirm-password validation, Show/Hide toggle, and Sign-in-matched styling (`page.tsx`, `reset-password-panel.tsx`).
- Verified with `corepack pnpm typecheck`, `corepack pnpm lint`, and `corepack pnpm build`.

## 2026-12-23 — Forgot Password, README, and Local $0 Demo Wrap-up
- Recorded DSD-025 (unverified accounts allowed; reset verifies email) and DSD-026 (local $0 demo only).
- Implemented forgot/reset password API/UI/outbox/tests, `buildApp`, `README.md`, `docs/DEMO_SCRIPT.md`, and `docs/SCREENSHOTS.md`; owner-verified in browser and pushed.

## 2026-12-23 — User Settings (Profile, Password, Email, Account Deletion)
- Recorded DSD-024 (deactivate and anonymize), implemented User Settings API/UI/tests, owner-verified, and pushed to private GitHub remote.

## 2026-12-23 — Phase 7 Attachments (Local Disk, $0)
- Installed `multer@2.5.0` (`cdc2b79`, `pnpm audit` clean).
- Implemented attachment models, upload/download/delete API with magic-byte validation & atomic quotas, tests, and UI (`2208a11`, `09315d6`, `a723b6b`, `7ea978f`, `a4b7ea7`, `65332ce`, `e10acc1`, `8e40fc3`).
- Owner tested Phase 7 uploads and downloads in the browser and pushed to private GitHub remote.

## 2026-12-22 — Phase 6 Collaboration (Comments, Notifications, Socket.IO)
- Installed `socket.io@4.8.4` and `socket.io-client@4.8.4` (`d92f0ef`, `pnpm audit` clean).
- Implemented comments, notifications, single-process Socket.IO hub, tests, and UI (`c93cb10`, `6e9a5c3`, `950a6fd`, `af2a828`, `35971e3`, `c5e88e7`).
- Owner tested Phase 6 live with two accounts and confirmed everything works.

## 2026-12-22 — Phase 3b invitations & member management
- Implemented invitations (no `tokenHash`, verified-email inbox/accept/decline, Mailpit), member list, `ADMIN` role changes, remove/leave with issue unassignment, atomic last-`ADMIN` protection, tests, and UI (`0ed0f5b`, `e2da5e4`, `13563f0`, `4013c68`).
- Owner completed two-account manual test for Phase 3b and confirmed it passed.

## 2026-12-22 — Phase 5 Core UI (Dashboard + Kanban)
- Fixed low security findings: integer `version` optimistic locking and `VIEWER` write-control hiding (`15d6fe9`).
- Added workspace summary aggregation endpoint + 4-role/isolation tests (`5e39421`) and Dashboard + Kanban UI (`ec66958`).
- Owner tested Phase 5 and confirmed it works.
- Repository backed up to private GitHub remote.

## 2026-12-22 — Phase 4 issues implementation
- Recorded DSD-022 (`OPEN`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, default `OPEN`).
- Implemented issue contracts, atomic `PROJECT_KEY-N` allocation, issue API/permissions, isolation/race tests, and responsive issue UI (`2842095`, `f1b700c`, `91e9cc5`, `0af9df3`, `cf77223`).
- Owner manually tested Phase 4 and confirmed it works.

## 2026-12-21 — Phases 1 and 3 owner verification
- Owner manually tested Phases 1 and 3 and confirmed everything works.
- All 12 tests, typecheck, lint, and build pass.

## 2026-12-20 — Initial blueprint
- Established BugTrack product and MVP scope.
- Documented target architecture and technology stack.
- Added Stitch design handoff requirements.
- Added AI-agent instructions and continuity process.
- Added quality gates against static/non-functional features.

## 2026-12-21 — DPLAN-021 runtime decision (DSD-012)
- Recorded owner approval of Node.js 24 LTS as the runtime baseline, with latest-supported-24.x patch and MongoDB driver 7.9.1+ within 7.9.x requirements.
- Recorded Node 26 as compatibility unconfirmed and preserved the requirement to revisit it before implementation or before Node 24 nears end of life.
- Updated deployment and project-control documentation. Atlas, MongoDB Server/FCV, Mongoose, and implementation remain unapproved; DPLAN-021 remains IN_PROGRESS.

## 2026-12-21 — DPLAN-021 conditional Atlas design baseline (DSD-013)
- Recorded conditional approval of a Core Dedicated M10 unsharded replica set as the Atlas design baseline, with documented M30+ scale-up conditions; no cluster creation or payment is authorized.
- Kept cost ceiling open and added current vendor-documented Free/Flex development evaluation limits. Neither Free nor Flex is approved.
- Preserved open MongoDB Server/FCV, Mongoose, region, backup, RPO/RTO, and implementation decisions. DPLAN-021 remains IN_PROGRESS.

## 2026-12-21 — DPLAN-021 zero-cost constraint (DSD-014)
- Set a strict $0/month ceiling for development and production, including compute, storage, backups, and data transfer; exclude paid services, paid overages, and time-limited credits.
- Superseded DSD-013's M10 baseline on cost and excluded Flex; retained DSD-013 history. Added an unapproved Atlas Free evaluation and documented its limits and lack of no-cost backup/restore.
- Flagged AWS runtime/load-balancing, ElastiCache, S3, and OpenAI API conflicts without changing those choices. Recommended demo/portfolio classification because bounded production RPO/RTO is unsupported. DPLAN-021 remains IN_PROGRESS.

## 2026-12-21 — DPLAN-021 demo/portfolio classification (DSD-015)
- Recorded no production availability/RPO/RTO guarantees, non-sensitive demo data only, and full security/authentication/workspace-isolation requirements.
- Added an unapproved, unexecuted proposal for manual `mongodump` exports to a laptop and compatible restore steps, including Atlas Free tool restrictions and consistency/security caveats.
- Kept Atlas Free unapproved and DPLAN-021 IN_PROGRESS; no implementation, database, or cloud resource was changed.

## 2026-12-21 — DPLAN-021 Atlas Free design baseline (DSD-016)
- Recorded conditional Atlas Free database design approval for the demo/portfolio deployment, subject to DSD-015 limits; transaction/index feasibility remains unverified.
- Verified from official docs that Atlas manages Free's MongoDB version and FCV. Free currently uses MongoDB 8.0, but 8.0 / FCV 8.0 cannot be pinned as an owner-controlled configuration.
- Updated compatibility assessment: Mongoose 9.13.6 and the DSD-012 driver floor have official compatibility evidence for MongoDB 9.0; exact dependency resolution and BugTrack behavior remain unverified.
- Kept DPLAN-021 IN_PROGRESS. No cluster was created, no implementation or tests were run, and no database/cloud resource was changed.

## 2026-12-21 — DPLAN-021 conditional client candidates (DSD-017)
- Recorded conditional retention of Mongoose 9.13.6 and MongoDB Node driver 7.9.1+ within 7.9.x, with mandatory security, patch, Atlas Free server-version, and Node 24 compatibility checks before implementation. Any required security fix outside the approved ranges returns to the owner.
- Verified current official docs list driver 7.10.0 as latest, security fixes in 7.9.0/7.9.1, and Node 24 compatibility for driver 7.x. No BugTrack dependency resolution or runtime validation exists.
- Updated DPLAN-021 disposition: closed cost/demo objectives and excluded paid MongoDB backup; listed unresolved provider/cloud conflicts, export proposal, region, transaction/index, reliability, retention, and deletion conditions. DPLAN-021 remains IN_PROGRESS; no package, cluster, implementation, or tests.

## 2026-12-21 — DPLAN-021 AI execution deferred in $0 demo (DSD-018)
- Deferred paid OpenAI API execution only for the $0 demo until an owner-approved no-cost provider exists; kept AI categorization in MVP and preserved earlier decisions.
- Specified full manual category selection without AI and an explicit Issue Detail unavailable message. The disabled-provider path creates no AI job, outbox item, quota use, or pending suggestion and shows no fake/sample suggestion or unavailable AI actions.
- Updated product, API, job, design, and control docs. No replacement provider, implementation, provider call, or test was authorized. DPLAN-021 remains IN_PROGRESS.

## 2026-12-21 — DPLAN-021 $0 queue/worker evaluation (DSD-019)
- Recorded approval for documentation-only comparison of free Redis/BullMQ with worker in API process, MongoDB-backed jobs without Redis, and safe in-request work.
- Added `ZERO_COST_QUEUE_WORKER_EVALUATION.md` with official Redis, BullMQ, Atlas Free, Socket.IO, and free-host limits; mapped remaining MVP jobs/Redis uses and evaluated recovery, sleep, realtime, and decision impact.
- Recommended MongoDB-backed polling as the strongest $0 demo candidate, subject to owner approval and design validation. No provider, architecture change, host, deployment, or implementation approved; DPLAN-021 remains IN_PROGRESS.

Use dated headings for future changes. Link changes to task IDs and decision records.

## 2026-12-21 — DPLAN-021 MongoDB job transport and Phase 1 planning (DSD-020)
- Recorded conditional approval of Atlas Free MongoDB-backed durable job/outbox polling for job transport only; worker may run inside the API process. Hosting, other Redis uses, Socket.IO adapter, and email provider remain undecided; no implementation or resource creation is authorized.
- Specified a proposed lease/fencing contract, five total attempts with terminal `FAILED`, duplicate-safe application handlers, configurable modest polling, and expiry checks that suppress expired email links. Values remain subject to technical validation.
- Added official-source email research: Mailpit local capture, Render Free SMTP port blocks, and Resend free-tier quotas and verified-domain requirement. No email provider or domain approved.
- Added `PHASE_1_LOCAL_AUTH_PLAN.md` for local setup and Register/Login/Logout, including real blockers and exact authorization text. Updated status, tracker, next steps, known issues, architecture, and decision log. DPLAN-021 remains IN_PROGRESS; no implementation, installation, resource creation, or tests were performed.

## 2026-12-21 — DSD-017 recheck and Phase 1 authorization (DSD-021)
- Rechecked MongoDB driver release notes and current Mongoose compatibility docs. Mongoose 9.13.6 is listed as compatible with MongoDB 8.x; keep the approved driver 7.9.1+ within 7.9.x and enforce the resolved version in the dependency lockfile.
- Recorded owner approval for local MongoDB Community 9.0.9 as an isolated, loopback-only single-node replica set and 30-minute idle / 7-day absolute session expiry with Secure, HttpOnly, SameSite=Lax cookies and CSRF controls.
- Enabled pnpm 12.30.1 through Corepack after reporting installed tools; Mailpit installation is deferred. No Atlas connection/resource, paid service, or other phase is authorized.
- Created the pnpm monorepo scaffold and lockfile; the API manifest and workspace override resolve MongoDB driver 7.9.1 exactly. `pnpm audit` reported no known vulnerabilities.

## 2026-12-21 — Local MongoDB replica set setup
- Added guarded `db:start`, `db:status`, and `db:stop` commands for the approved isolated MongoDB 9.0.9 replica set on `127.0.0.1:27018`, with its own local data directory.
- Fixed mongosh argument quoting for replica-set initialization and used a graceful MongoDB shutdown; confirmed the existing standalone service on `127.0.0.1:27017` remained unchanged.
- Documented the local development URI and lifecycle commands. Verified start, status, graceful stop, restart, and status; authentication remains pending.

## 2026-12-21 — Local authentication API
- Added MongoDB-backed registration and one-time email verification with Argon2id password hashes, unique/indexed user data, 24-hour hashed verification tokens, and an AES-256-GCM encrypted transactional email outbox.
- Added loopback SMTP dispatch with expiring leases, up to five retries, explicit terminal failures, and no claim of delivery when SMTP is unavailable.
- Added login/logout/current-user routes with opaque hashed session tokens, 30-minute sliding idle expiry capped at seven days, Secure/HttpOnly/SameSite=Lax cookies, authentication rotation, CSRF/origin validation, and rate limits.
- Added local environment example and API/schema documentation. MongoDB-backed API integration tests cover registration privacy, verification, session rotation/revocation/expiry, CSRF, origin validation, outbox delivery, and SMTP retry behavior. UI and Mailpit capture remain pending.

## 2026-12-21 — Local authentication UI
- Replaced the scaffold landing page with an accessible register/login flow connected to the real API, including verification-link handling, session restoration, CSRF-protected logout, and explicit unavailable-email messaging.
- Browser-tested registration, verification-link handling, login, and logout against the local API using a temporary demo identity, then removed its MongoDB records. SMTP capture E2E remains pending; Mailpit was not installed.

## 2026-12-21 — Owner-approved local Mailpit integration
- Installed Mailpit v1.35.1 from the official Windows AMD64 release in the user-local BugTrack tools directory after verifying the published SHA-256; no PATH or system-wide changes.
- Added a checksum-verifying installer and guarded start/status/stop commands that bind the UI/API and SMTP listeners only to 127.0.0.1.
- Configured the API example for local SMTP and added an integration assertion that a successfully consumed verification link cannot be reused.
- Fixed the captured verification URL to open the existing root-page UI instead of a nonexistent route. Verified register → captured email → verification → login → logout in the browser, and rejected both expired and reused links; removed the three temporary accounts and cleared Mailpit's local capture database.
- Passed API integration tests, typecheck, lint, production build, and the Mailpit lifecycle checks. No Phase 2 work or hosted email integration was started.

## 2026-12-21 — Authorized Phase 3 workspace and project slice
- Added membership-authoritative workspace/project APIs, globally unique safe slugs, creator-only provenance fields, per-workspace project keys, and concealed 404 responses for non-members.
- Added seeded role-permission, creator-without-membership, and cross-workspace isolation tests; API tests, typecheck, and build passed.
- Added a responsive dark workspace/project UI and separately restyled the existing auth screen without changing its behavior. Web typecheck/build and browser workspace/project create, settings, project edit/archive, logout, keyboard focus, and narrow-layout checks passed.
- Updated only the Phase 3 roadmap items and directly related schema, API, permission, and project-control records. Invitation/member management and every other roadmap item remain unimplemented and unauthorized. DPLAN-021 remains IN_PROGRESS.
- Commits: `51507ba`, `84ce0cf`, `486ce01`, `312a8ce`.
