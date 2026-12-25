# Next Steps — Handoff Note

## Current state
All local `$0` MVP phases and enhancements (`1`, `3`, `3b`, `4`, `5`, `6`, `7`, User Settings/`DSD-024`, Forgot Password/`DSD-025`, Stages 1–6/`DSD-027..DSD-029`, `repro-draft`/`DSD-030`, responsive UI, and top-bar/sidebar polish) are implemented and synced on `master` (`d476dc7`). `DPLAN-021` (asynchronous AI categorization flow and UI contract) remains `IN_PROGRESS` per `DSD-026` (local `$0` demo only). Next step: manual browser verification of the latest UI polish.

## Latest implementation update — User Settings
- Recorded `DSD-024` (account deletion = deactivate and anonymize, not hard deletion) and added strict Zod schemas (`9f74812`).
- Implemented `PATCH /auth/me`, `POST /auth/change-password` (revokes other sessions, rotates current cookie), `POST /auth/change-email`, `POST /auth/confirm-email-change` (token-only), and `POST /auth/delete-account` (`adminChangeCounter` lock) (`d4fae51`, `b04ded8`).
- Added User Settings UI (`account-settings-panel.tsx`).
- Owner tested User Settings and pushed to private GitHub remote.
- **Planned for later (not implemented):** Forgot-password reset by email.

## Latest implementation update — Phase 7 Attachments
- Installed exact `multer@2.5.0` and `@types/multer@2.3.0` (`cdc2b79`, `pnpm audit` clean).
- Added `attachments` collection/indexes and atomic quota counters (`2208a11`).
- Implemented local-disk upload/download/delete API (`09315d6`) with magic-byte + UTF-8 validation, atomic quota reservation, hardened download headers, and 24h stale temp-file cleanup.
- Added isolation/quota-race tests (`a723b6b`, `a4b7ea7`, `65332ce`, `e10acc1`, `8e40fc3`) and Attachments UI with `fetch`-and-Blob download (`7ea978f`).
- Owner tested Phase 7 uploads and downloads in the browser and pushed to private GitHub remote.

## Latest implementation update — Phase 6 Collaboration
- Installed exact `socket.io@4.8.4` and `socket.io-client@4.8.4` (`d92f0ef`, `pnpm audit` clean).
- Added `comments` and `notifications` models/indexes + `resend` role/expiry tests (`c93cb10`).
- Implemented comments/notifications API and Socket.IO hub (`6e9a5c3`): exact `WEB_ORIGIN` CORS, session-cookie auth without extending idle timer, `join`/`leave` with membership verification, ID-only events after DB write, and immediate socket disconnect on member removal/leave. Lost events are recovered by refetching over REST on reconnect.
- Added collaboration & Socket.IO isolation tests (`950a6fd`) and Comments + Notifications UI (`af2a828`), plus notification bell (`c5e88e7`), socket logout/expiry disconnect (`35971e3`), and test fixes (`fa1f8ac`, `a111493`, `0b90c25`, `0707747`).
- Owner tested Phase 6 live with two accounts (comments, mention notifications, bell, logout, and member removal) and confirmed everything works.

## Latest implementation update — Phase 3b invitations & member management
- Added `invitations` collection/indexes (no `tokenHash`, no TTL deletion) and `createInvitationSchema` / `updateMemberRoleSchema` (`0ed0f5b`).
- Added invite, inbox, accept/decline, list/revoke, member list, role change, and remove/leave endpoints (`e2da5e4`) with atomic last-`ADMIN` protection and issue unassignment + activity logging on removal/leave.
- Added isolation and concurrent last-`ADMIN` race tests (`13563f0`) and Members & Inbox UI (`4013c68`).
- Owner completed the two-account manual test for Phase 3b (invitations, Mailpit, Inbox accept, member management) and confirmed it passed.

## Latest implementation update — Phase 5 Core UI
- Fixed both low security findings (`15d6fe9`): replaced `expectedUpdatedAt` with integer `version` (`expectedVersion`) on issue updates/archive, and wired `canWrite` in `workspace-dashboard.tsx` to hide write controls from `VIEWER`s.
- Added `GET /api/v1/workspaces/:workspaceId/summary` (`5e39421`) using real MongoDB aggregations (active counts by status/priority/category plus separate `archivedIssueCount`), with cross-workspace `404` and 4-role tests.
- Added Dashboard summary view and 4-column Kanban board (`OPEN`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`) with keyboard-accessible move controls, optional drag-and-drop, and `409` reload handling (`ec66958`).
- Owner tested Phase 5 manually and confirmed it works.
- Repository backed up to private GitHub remote (`origin/master`).

## Latest implementation update — Phase 4 issues
- Added `issues` and `issue_activities` collections/indexes, atomic `nextIssueNumber` key allocation (`PROJECT_KEY-N`) in a MongoDB transaction, and `DSD-022` workflow statuses (`OPEN`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`).
- Added issue CRUD/archive, optimistic concurrency (`expectedUpdatedAt`), escaped search, and role/cross-workspace 404 isolation tests (`apps/api/test/issues.integration.test.ts`).
- Added responsive Issue List, Create Issue (manual category required), and Issue Detail (activity history + DSD-018 AI-unavailable notice) in `apps/web/src/app/issues-panel.tsx`.
- Commits: `2842095` DSD-022, `f1b700c` contracts/models, `91e9cc5` issue API, `0af9df3` issue tests, `cf77223` issue UI, `9728bee` docs.
- Owner manually tested Phase 4 (issues) in the browser and confirmed it works.

## Latest implementation update — Phase 3 workspaces and projects
- Added workspace, membership, and project collections/indexes and authenticated routes. Membership alone authorizes workspace/project access; non-members receive the same 404 behavior as missing IDs. Creator membership is transactional; slug and project-key constraints are enforced.
- Added seeded `PROJECT_MANAGER`, `DEVELOPER`, and `VIEWER` permission tests plus owner-without-membership and cross-workspace concealment tests.
- Added responsive dark workspace/project screens for selection, creation, settings, project detail/edit/archive. Invitations and member-management remain unimplemented; only the creator gets an initial membership in the UI.
- Restyled the existing auth screen using shared dark CSS variables without changing auth behavior. API/web typechecks, API tests/build, web build, browser flows, keyboard focus, and narrow-screen layout checks passed.
- Commits: `51507ba` API, `84ce0cf` membership/role tests, `486ce01` auth theme, `312a8ce` workspace/project UI, `6ecc795` Phase 3 documentation.
- Owner verified Phases 1 and 3 manually in the browser (everything works) and confirmed all 12 tests, typecheck, lint, and build pass.

## Latest design planning update
- Recorded conditional desktop visual approval as DSD-001; design handoff remains incomplete and implementation beyond the authorized Phase 1 setup/authentication and current Phase 3 workspace/project slice remains blocked.
- Updated `project-docs/03-design/STITCH_DESIGN_WORK_PLAN.md` with DPLAN-001..DPLAN-020, dependencies, and acceptance criteria.
- Updated design handoff, review report, decision log, tracker, and project status. No application code changed; no tests were run (documentation-only task).
- Added `DESIGN_TOKENS.md`, `REUSABLE_COMPONENT_SPEC.md`, `RESPONSIVE_DESIGN_SPEC.md`, and `STITCH_EXPORT_INDEX.md`. DPLAN-003 and DPLAN-020 are complete; DPLAN-002 remains in progress; DPLAN-004..DPLAN-008 are blocked because Stitch authoring/export access and responsive PNGs are unavailable.
- Recorded DSD-002 in `DECISION_LOG.md` and aligned the MVP, PRD, user flow, Create Issue handoff, review report, and tracker: category suggestion only, explicit user acceptance, all other visible AI actions out of scope.
- DPLAN-021 records DSD-003 flow alignment across product, architecture, API, and design docs: persist before enqueue; suggestion appears only post-creation; explicit accept/dismiss; technical contracts remain open and implementation remains unauthorized.
- Recorded DSD-004 owner decisions: show suggestions on Issue Detail, share the manual/AI controlled category list, permanently dismiss each suggestion, and require issue-edit permission for acceptance. Initial reuse of `BUG | TASK | FEATURE` as category was only a proposal and is superseded by DSD-005, which confirms category is distinct from issue type.
- Recorded DSD-005 technical direction: category is separate from type; issue editors may accept/dismiss; persisted Issue Detail state uses realtime invalidation/refetch; retries reuse generation; new generations require explicit regeneration; accept/dismiss use dedicated endpoints. DSD-006 subsequently approved the values; detailed operational/API contracts remain open.
- Recorded DSD-006: all eight category values are approved; category is required on every issue, separate from type; manual and AI use the same enum; AI acceptance is explicit; `OTHER` is fallback. Added create/edit/import/historical requiredness. DSD-007 subsequently approved the historical backfill policy.
- Recorded DSD-007 approval of the historical backfill policy: active and archived retained issues included, archived state preserved, reliable-data-only classification, no type inference or automatic `OTHER`, unresolved records held for authorized manual classification, audit outcomes/corrections, and requiredness enforcement only after complete valid coverage.
- Added `RETENTION_AND_DELETION_PROPOSAL.md` and log record `PROP-021-RET-001`, covering AI suggestion/outbox/idempotency/audit retention, issue/project/workspace cascades, active jobs and deletion races, S3 cleanup, backups/PITR, restore replay, and legal/privacy/operational risks. DSD-008 conditionally approved listed retention periods; hard-delete behavior remains pending.
- Recorded DSD-008 conditional approval of suggestion/outbox/idempotency/ordinary-record retention periods and required restore/cascade constraints. Audit tombstones, backup validation, S3 versioning/deletion, restore controls, and hard-delete behavior remain conditional or pending review.
- Added API reliability and regeneration proposal `PROP-021-API-001`: schemas/examples, status/error mapping, scoped hashed idempotency, concurrent replay, first-terminal-transition-wins, category-revision protection, and proposed regeneration quotas. DSD-008's 24-hour idempotency retention is approved. DSD-009/010 subsequently recorded product approval and conditional API/quota approval; technical validation remains open. DPLAN-021 stays IN_PROGRESS.
- Recorded DSD-009: explicit, user-triggered Issue Detail regeneration is an MVP action with issue-edit permission; PENDING/AVAILABLE block it, ACCEPTED/DISMISSED/FAILED permit it, retries reuse a generation, and archived issues are read-only for AI categorization. DSD-010 conditionally approves the API structure/DTOs/errors, idempotency mechanics, and rate limits, pending technical validation.
- Added `PROP-021-IDEM-001` concrete key generation/HMAC rotation, request fingerprint, expiry/reuse boundary, response replay, transaction/index, and crash/duplicate-dispatch recovery recommendations. DSD-011 conditionally approved it; database feasibility and implementation remain unapproved. Archived issues reject regeneration and replay, and authorization/resource checks precede replay. At-least-once job delivery remains explicit.
- Added `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md` with vendor-document-backed transaction, index, archive-race, and operational analysis. The review verifies platform capabilities only; no BugTrack Atlas deployment or version configuration was available to inspect. DPLAN-021 remains IN_PROGRESS.
- Added `MONGODB_DEPLOYMENT_DECISION_BRIEF.md` with Atlas options, a recommended replica-set configuration, proposed MongoDB/Mongoose/driver versions, compatibility evidence, and a deployment evidence checklist. DSD-012 and DSD-013 now record conditional runtime and Atlas design decisions; MongoDB Server/FCV, Mongoose, region, backup, RPO/RTO, cost, and implementation remain open/unapproved.
- Revised the deployment brief to propose Node 24 LTS (longer current support runway than Node 22), clarify that MongoDB driver 7.9.1 is a patched candidate within Mongoose 9.13.6's transitive `~7.9` range rather than a verified lockfile resolution, and make region, availability, backup/PITR, RPO/RTO, and cost explicit owner decisions. M10 burstable limits and M30+ scale-up criteria are explicit.
- Owner approved Node.js 24 LTS as the runtime baseline in DSD-012. Use the latest supported 24.x security patch when implementation is authorized; require MongoDB Node driver 7.9.1 or later within 7.9.x, since `~7.9` alone does not guarantee the minimum. Node 26 is compatibility unconfirmed, not incompatible, and must be revisited before implementation or before Node 24 nears end of life. Atlas, MongoDB Server/FCV, Mongoose, and implementation remain unapproved.
- Owner conditionally approved a Core Dedicated M10 unsharded replica set as the Atlas design baseline in DSD-013, subject to M30+ scale-up conditions. This authorizes no cluster creation/payment. Revisit M10 after setting the cost ceiling. Free and Flex are development options to evaluate, not approved; the deployment brief documents transaction, index, connection, and backup limits.
- Owner set the DSD-014 cost ceiling to $0/month for both development and production, including compute, storage, backups, and data transfer. No paid services, paid overages, or time-limited credits. DSD-013's M10 baseline is superseded on cost; Flex is excluded. Atlas Free is under evaluation and remains unapproved. Its optional backups cost $0.10/day and are excluded, so no bounded RPO/RTO is supportable without another approved no-cost backup arrangement. The deployment brief recommends demo/portfolio classification pending owner decision and flags AWS, Redis, S3, and OpenAI conflicts without changing them.
- Owner approved DSD-015 demo/portfolio classification: no production availability/RPO/RTO guarantees; non-sensitive demo data only; evaluate free manual `mongodump` exports to a laptop and restore steps as a proposal, without running anything; preserve all security, authentication, and workspace-isolation requirements. Atlas Free and replacement services remain unapproved. The deployment brief documents the Free-tier tool restrictions and an unexecuted restore outline.
- Owner conditionally approved DSD-016 Atlas Free as the demo/portfolio database design baseline, subject to all DSD-015 limits. Official Atlas docs say Free currently uses MongoDB 8.0 but Atlas manages upgrades; users cannot select/pin a major version, and Atlas controls FCV. The 8.0/FCV 8.0 proposal is therefore not achievable as a pinned owner-controlled configuration. Official Mongoose and driver compatibility docs cover the proposed Mongoose 9.13.6 and driver 7.9.1+ within 7.9.x against MongoDB 9.0; exact dependency resolution, transaction/index feasibility, and BugTrack runtime behavior remain unverified. No cluster or implementation is authorized; DPLAN-021 remains IN_PROGRESS.
- Owner approved DSD-017: retain Mongoose 9.13.6 and driver 7.9.1+ within 7.9.x as conditional candidates only. Official review on 2026-12-21 found MongoDB driver 7.10.0 listed as latest, 7.9.1 includes fixes for CVE-2026-129929/-129930, 7.9.0 includes CVE-2026-126835, and the official compatibility table includes Node 24 for driver 7.x through 7.10. Before implementation, recheck driver/Mongoose advisories and latest patches, Atlas Free's current server version, and Node 24 compatibility. If a required fix is outside the approved ranges, return to the owner. No package installation or implementation authorized.
- Owner approved DSD-018: defer paid OpenAI execution only in the $0 demo until an owner-approved no-cost provider exists. AI categorization remains an MVP requirement; manual category selection/editing works fully without AI. Issue Detail shows the deployment-unavailable message, no fake/sample suggestion or AI actions, and no job/outbox/quota/PENDING suggestion is created while the provider is disabled. No replacement provider or implementation approved.
- DSD-019's documentation-only evaluation is recorded in `../02-architecture/ZERO_COST_QUEUE_WORKER_EVALUATION.md`; DSD-020 subsequently conditionally approved its MongoDB-backed job-transport baseline.
- Owner conditionally approved DSD-020 MongoDB-backed durable job/outbox polling on Atlas Free for job transport only; worker may run inside the API process. DSD-020 does not decide hosting, other Redis uses, Socket.IO adapter, or email provider and does not authorize implementation. Queue values and Atlas feasibility still need technical validation.
- Researched $0 account email: Mailpit is the local capture proposal; Render Free blocks SMTP 25/465/587; Resend free HTTP API requires a verified domain for arbitrary recipients and no provider/domain is approved.
- Added `../02-architecture/PHASE_1_LOCAL_AUTH_PLAN.md` for local setup and register/login/logout (including local verification-email capture). DPLAN-021 remains IN_PROGRESS.

## DPLAN-021 disposition after cost and demo decisions

### Closed by owner decisions
- **Cost ceiling:** DSD-014 fixes $0/month for development and production, including compute, storage, backups, and transfer; no paid services, overages, or expiring credits.
- **Paid Atlas candidates:** M10 no longer fits and is superseded on cost (DSD-013 history retained); Flex is excluded. Paid Free backup is also excluded by the ceiling.
- **Deployment classification and production objectives:** DSD-015 classifies the target as demo/portfolio, allows non-sensitive demo data only, and explicitly gives no production availability, RPO, or RTO guarantees. Selecting production targets is closed out as a non-goal for this deployment.
- **Atlas baseline:** DSD-016 conditionally approves Atlas Free for demo/portfolio design, with all DSD-015 conditions. Atlas Free's current MongoDB 8.0 is managed by Atlas; the owner cannot pin server version/FCV. The prior 8.0/FCV 8.0 pinned proposal is therefore marked not achievable, not left as a selection question.
- **Client candidates:** DSD-017's security/version/compatibility recheck is complete for the local Phase 1 workspace. Mongoose 9.13.6 and driver 7.9.1 are pinned in the manifest/lockfile; workload and Atlas validation remain outstanding. Repeat the check before future implementation if the resolved versions change.
- **AI execution in the $0 demo:** DSD-018 defers paid OpenAI execution until an owner-approved no-cost provider exists; this is not removal from the MVP. Manual category selection/editing remains fully available. Issue Detail displays a deployment-unavailable message, no fake/sample suggestion or AI action. The disabled provider creates no job, outbox entry, quota use, or pending suggestion.
- **Queue/worker design:** DSD-020 conditionally approves Atlas Free MongoDB-backed durable polling for job transport only. Worker can run in the API process. Proposed lease/fencing, five total attempts, terminal failure, duplicate-safe handlers, 5-second default polling with idle backoff, and email expiry checks remain to be validated against Atlas Free and DSD-008. Hosting, other Redis uses, Socket.IO adapter, and email provider remain open.
- **Phase 1 local authentication:** See `../02-architecture/PHASE_1_LOCAL_AUTH_PLAN.md`. DSD-021 approves isolated MongoDB 9.0.9 single-node replica set on 127.0.0.1:27018 and 30-minute idle / 7-day absolute sessions with Secure, HttpOnly, SameSite=Lax cookies and CSRF controls. The existing standalone service/data on 127.0.0.1:27017 remains untouched. Mailpit v1.35.1 is installed user-locally; loopback-only SMTP, captured-email UI flow, and expiry/reuse rejection passed. Hosted email remains out of scope.

### Still open before DPLAN-021 can be completed
- Owner decisions remain for AWS runtime/ALB, Redis uses other than job transport, Socket.IO multi-instance coordination, S3/file storage, and email provider under the $0 ceiling. DSD-018 defers paid OpenAI execution in this demo; a replacement provider remains unapproved.
- Choose an Atlas Free region from its supported subset; no region or cluster exists.
- Decide whether to accept the proposed laptop `mongodump` and restore approach; if accepted, set cadence/retention, local encryption/access/loss protection, consistency/write pause, and compatible restore destination. Do not run commands or validation now.
- Complete documentation-only Atlas Free transaction/index feasibility review: exact transaction/session propagation, unique/partial/TTL indexes and limits, storage impact, connection/throughput fit, retries/concerns, and tier-limited monitoring. No BugTrack runtime/cluster validation exists; any remaining uncertainty needs explicit owner disposition.
- Resolve API/job reliability conditions: quota storage and race safety/provider-budget constraints; idempotency stale-key/expiry reuse, HMAC secret rotation and previous-secret retention margin; technically validate DSD-020 lease/retry/poll contract and retention alignment; and resolve archival races with committed/pending generations and workers.
- Resolve DSD-008/retention conditions: audit tombstone minimization/pseudonymization and workspace deletion; privacy/operational review of any backup periods or export retention; S3 versions/delete markers/object-lock and cleanup; restore deletion replay and tenant-isolation checks; and review of the proposed hard-delete cascade/state machine. Hard deletion remains unapproved.
- Keep full security, authentication, and workspace isolation conditions in force. No production guarantee is introduced by the demo classification.
- Before any implementation, recheck current security advisories, latest patched Mongoose/driver versions, Atlas Free server version, Node 24 compatibility, and the exact eventual dependency resolution. A security fix outside approved ranges requires another owner decision.
- Complete documentation consistency and record each technical/owner disposition without marking conditional or unverified items complete.

## Next exact actions
1. Provide the editable Stitch project/session or enable a Stitch authoring/export connection and source references.
2. Resolve DPLAN-001's accepted route/semantics details in the documentation; no values were included in the current workspace record.
3. Continue DPLAN-002 by confirming unevidenced token values and verifying contrast for all button variants/states from Stitch source or complete exports.
4. Complete documentation-only technical validation of DSD-020's MongoDB job/outbox lease/fencing, retries, polling/storage/index limits, worker sleep/recovery, idempotency and retention behavior. This does not authorize code or resources.
5. Execute DPLAN-004..DPLAN-008 in Stitch using `RESPONSIVE_DESIGN_SPEC.md`, remove/flag unsupported Create Issue controls, export actual viewport/state PNGs, inspect them against acceptance criteria, and correct the All Issues source artifact.
6. Complete DPLAN-009..DPLAN-015: responsive My Issues/Inbox/Settings and designs for login/register, workspace selection/creation, project overview, and members/invitations.
7. Complete documented API/permission contracts before finalizing DPLAN-017 interaction mapping; no design work may invent missing contracts.
8. Complete accessibility/keyboard guidance and state/artifact audit (DPLAN-016..DPLAN-018), then owner review and handoff closure (DPLAN-019).
9. Keep invitations/member management and every other roadmap item blocked unless the owner gives separate scoped authorization. Design handoff closure does not authorize implementation.

**Immediate next action:** Review the completed Phase 3 workspace/project slice and its local check instructions. Do not start invitations, another roadmap phase, connect to Atlas, or expand scope without new authorization. DPLAN-021 remains IN_PROGRESS.

## Agent session protocol
At the beginning of a future session, inspect repository state and read:
- `AGENTS.md`
- `PROJECT_STATUS.md`
- `NEXT_STEPS.md`
- `TASK_TRACKER.md`
- `KNOWN_ISSUES.md`

At the end, update this file with completed work, exact tests/commands run, blockers, and the next single task.
