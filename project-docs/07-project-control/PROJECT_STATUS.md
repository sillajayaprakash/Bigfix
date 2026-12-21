# Project Status

**Overall status:** Scoped Phase 1 local implementation; broader planning and design handoff continue.
**Application implementation:** Phase 1 workspace, isolated local MongoDB setup, authentication API, local registration/login/verification/logout UI, and loopback-only Mailpit v1.35.1 capture are implemented and verified. Captured-email browser flow and expired/reused-link checks passed.
**Current release target:** MVP.  
**Last updated:** 2026-12-21.

**Design decision:** Current desktop visual direction conditionally approved (DSD-001); design handoff is incomplete. Implementation outside the explicitly authorized local Phase 1 remains blocked.

**AI/category decisions:** DSD-002..DSD-011 retain optional async categorization, persist-before-enqueue, required controlled category, Issue Detail persisted state with realtime invalidation/refetch, issue-edit permission for accept/dismiss/regenerate, same-generation retries, and explicit user-triggered regeneration. PENDING/AVAILABLE block regeneration; ACCEPTED/DISMISSED/FAILED permit it; archived issues are read-only for AI categorization and reject regeneration/replay. DSD-010/011 conditionally approve API/idempotency direction and server-side quotas. DSD-012 approves Node.js 24 LTS runtime baseline only. DSD-014 sets $0/month for development and production, including compute, storage, backups, and data transfer; no paid services, paid overages, or time-limited credits. DSD-013's M10 baseline is superseded on cost; Flex is excluded. DSD-015 classifies the $0 deployment as demo/portfolio only, prohibits production availability/RPO/RTO guarantees, limits use to non-sensitive demo data, and preserves all security, authentication, and workspace-isolation requirements. DSD-016 conditionally approves Atlas Free as the demo/portfolio database design baseline; transaction/index feasibility remains unverified. Atlas manages Free MongoDB version and FCV, so 8.0/FCV 8.0 cannot be pinned as owner-controlled. DSD-017 keeps Mongoose 9.13.6 and driver 7.9.1+ within 7.9.x as conditional candidates with mandatory pre-implementation checks. DSD-018 defers paid OpenAI execution only in the $0 demo; AI remains an MVP requirement. Manual category selection/editing works without AI. With no provider enabled, Issue Detail explains AI is unavailable, shows no fake suggestion/actions, and no AI job/outbox/quota/pending record is created. No replacement provider is approved. DSD-019 records the official-source queue/worker evaluation. DSD-020 conditionally approves MongoDB-backed durable job/outbox polling on Atlas Free for job transport only, with worker allowed inside the API process. Hosting, other Redis uses, Socket.IO adapter, and email provider remain undecided; implementation/resource creation is not authorized. The proposed lease/retry/poll values, technical feasibility, dependency resolution, remaining cloud conflicts, and retention conditions stay open. The email research and Phase 1 plan are documented in `ZERO_COST_QUEUE_WORKER_EVALUATION.md` and `PHASE_1_LOCAL_AUTH_PLAN.md`. DPLAN-021 is IN_PROGRESS.

**Design work update:** Evidence-based token and component docs, a 34-file PNG index, and preliminary responsive briefs are available. DPLAN-002 remains in progress; DPLAN-004..DPLAN-008 are blocked pending Stitch authoring/export access; DPLAN-003 and DPLAN-020 are documented complete. Owner says DPLAN-001 is accepted; mapping details are not recorded locally.

## Approved decisions
- Separate Next.js frontend and Express backend.
- pnpm monorepo.
- Email/password + opaque server-side sessions.
- MVP first.
- Vercel + AWS + MongoDB Atlas.
- MongoDB, Redis/BullMQ, S3, Socket.io, OpenAI.

## Current phase
Phase 1 local repository foundation and Register/Login/Logout, including email verification. The auth API and browser UI are implemented; API tests use the approved MongoDB 9.0.9 replica set on `127.0.0.1:27018`; the existing standalone on port `27017` is unchanged. Mailpit v1.35.1 is installed user-locally from its official release, with loopback-only SMTP and UI/API listeners; the actual email browser flow and expiry/reuse rejection are verified. DSD-021 records the approved local database topology and session/cookie policy; DPLAN-021 remains IN_PROGRESS.

## Completed
- Initial product concept and stack selected.
- High-level architecture and MVP boundary documented.
- AI-agent rules and project-control templates prepared.
- Current desktop visual direction conditionally approved (DSD-001); prioritized design work plan documented. Design handoff is not complete.
- Local Phase 1 workspace scaffold and driver pin committed; isolated MongoDB replica set start/status/stop commands verified.
- Registration, email verification, login/logout, opaque server-managed sessions, CSRF/origin checks, and encrypted verification-email outbox are implemented in the API. SMTP is configured for the local Mailpit capture service.
- The browser UI is connected to the auth API, including registration, login, verification-link handling, session restoration, and logout. It clearly reports that email delivery is unavailable when loopback SMTP is not configured.

## Pending before coding
- Owner review of this blueprint.
- Detailed final database/API contracts.
- All outstanding conditions in `project-docs/03-design/DESIGN_REVIEW_REPORT.md`: eight-screen tablet/mobile designs, missing documented screens, states, interaction/API mapping, design tokens/components, accessibility/keyboard specification, source references, and final owner review. Track work in `project-docs/03-design/STITCH_DESIGN_WORK_PLAN.md`.
- Owner/Stitch confirmation for unevidenced token values, responsive variants, source-specific component states, and primary-action contrast across all variants/states.
- The Create Issue PNG still shows the old in-form AI action; editable source is unavailable, so it cannot yet be corrected/re-exported. Responsive tasks remain blocked pending Stitch source and exports.
- DPLAN-021 conditions remain: audit tombstone minimization/pseudonymization and workspace-deletion handling; privacy/operational validation of provisional backup periods; S3 version/delete-marker/object-lock behavior; restore replay/tenant checks; and approval of the hard-delete cascade state machine. Exact API/job/realtime/transaction proposals remain open. See `RETENTION_AND_DELETION_PROPOSAL.md` and conditional log entry `PROP-021-RET-001`. DSD-006/DSD-007 remain unchanged and approved.
- DSD-010/011 conditional API approval requires technical validation of DTO/error consistency, transaction and unique-index feasibility, quota storage/provider budget, and the operational margin for previous HMAC secrets. `PROP-021-IDEM-001` is conditionally approved; its implementation and database feasibility are not. DSD-008's 24-hour idempotency-record retention period remains approved. DSD-009 regeneration UI and state eligibility are accepted.
- `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md` documents official platform capabilities and constraints. It does not verify the actual Atlas deployment, and no index creation or transaction test was run.
- DSD-012 approves Node.js 24 LTS as the DPLAN-021 runtime baseline. The local Phase 1 workspace uses Node.js 24.16.0 and pins Mongoose 9.13.6 plus MongoDB Node driver 7.9.1 in the API manifest, workspace override, and lockfile; `pnpm audit` found no known vulnerabilities. DSD-017's security/compatibility recheck is recorded. Node 26 compatibility is unconfirmed, not incompatible; revisit before Node 24 nears end of life. BugTrack workload behavior and Atlas deployment remain unvalidated; DPLAN-021 remains IN_PROGRESS.
- Stitch project/session access and export capability to produce and inspect the required tablet/mobile PNGs.
- Design tokens and interaction states.
- Task breakdown and dependencies.
- Phase 1 local implementation is authorized under DSD-021. All other phases, Atlas/cloud resources, paid services, and deployment remain unauthorized.

## DPLAN-021 runtime, Atlas, cost, and classification decisions (DSD-012/DSD-017)

Node.js 24 LTS is approved as the runtime baseline. At future implementation steps, recheck/use the latest supported 24.x security patch. The local Phase 1 workspace pins MongoDB Node driver 7.9.1 exactly (within the approved 7.9.x range) and Mongoose 9.13.6; the lockfile resolves both. Node 26 compatibility is unconfirmed, not incompatible; revisit before Node 24 nears end of life. Atlas remains a conditional design baseline, not a tested deployment; BugTrack transaction/index behavior is unverified. DPLAN-021 remains IN_PROGRESS.

DSD-014 sets the monthly cost ceiling to $0 for development and production, including compute, storage, backups, and data transfer; it disallows paid services, paid overages, and time-limited credits. DSD-013's M10 design baseline is superseded on cost; its history and M30+ scale-up conditions remain recorded, but M10 does not fit. Flex is excluded. Atlas Free is the only current Atlas candidate for evaluation, not approved. Official docs indicate transactions exist on supported MongoDB versions but do not validate this exact BugTrack transaction/index workload; Free has a 0.5 GB combined data/index limit, max 500 connections, 100 operations/sec, inactivity pause at 30 days, and no backup within $0. Free's optional preview backup costs money. Without separately stored backup, no bounded RPO/RTO is supportable; recommend demo/portfolio classification. AWS runtime/ALB, ElastiCache, S3, and OpenAI API conflict with $0. Do not change or remove those choices without owner approval.

DSD-015 accepts demo/portfolio classification with no production availability/RPO/RTO guarantees, non-sensitive demo data only, and full security/authentication/workspace isolation. Evaluate `mongodump` to a laptop and restore steps as an unapproved, unexecuted proposal. DSD-016 conditionally approves Atlas Free as the database design baseline subject to all DSD-015 limits. Atlas Free currently runs MongoDB 8.0 but Atlas manages version upgrades and FCV; owner-controlled pinning of 8.0/FCV 8.0 is unavailable. Current Mongoose docs include 9.x with MongoDB 8.x, and the local dependency graph is pinned to Mongoose 9.13.6 and driver 7.9.1. BugTrack runtime compatibility and actual transaction/index feasibility remain unverified. No cluster creation or Atlas implementation is authorized. DPLAN-021 stays IN_PROGRESS.

DSD-017's pre-implementation recheck is recorded above. The Phase 1 dependency manifest and lockfile enforce Mongoose 9.13.6 and driver 7.9.1; the reviewed release notes identify no newer security fix requiring a version outside DSD-017's approved range, and `pnpm audit` found no known vulnerabilities. Repeat the security/version check before future Atlas or other-phase implementation if versions change. No Atlas connection/resource, paid service, or deployment is authorized.

DSD-018 defers paid OpenAI API execution in the $0 demo until the owner explicitly approves a no-cost provider. AI categorization remains in MVP and prior AI decisions are preserved. Manual category selection/editing must fully work without a provider. When unavailable, Issue Detail says “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” It shows no fake/sample suggestion or AI action, and the disabled deployment creates no job, outbox, quota consumption, or PENDING suggestion. No replacement provider or implementation is approved.

DSD-019 authorized documentation-only comparison of three $0 job arrangements. DSD-020 conditionally approves MongoDB-backed durable job/outbox polling on Atlas Free for job transport only, with a worker inside the API allowed. The baseline requires leases/fencing, bounded retries, a terminal failed state, duplicate-safe handlers, configurable modest polling, and expiry checks for email/reset links. Proposed values and Atlas feasibility remain to be validated. Hosting, other Redis uses, Socket.IO adapter, and email provider remain undecided; no implementation or resource creation is approved.

The $0 account-email review found Mailpit suitable for local capture. Render Free blocks SMTP ports 25/465/587. Resend's free tier may send through HTTPS but requires a verified domain for arbitrary recipients; no hosted provider or domain is approved. `PHASE_1_LOCAL_AUTH_PLAN.md` covers local Register/Login/Logout only; DSD-021 resolves implementation authorization, MongoDB topology, and session expiry. Mailpit v1.35.1 is owner-approved and installed user-locally; captured-email browser flow and expiry/reuse rejection are verified.

## Current blockers
- Desktop visual direction is conditionally approved; all handoff conditions remain open. Conditional design approval does not authorize implementation.
- Exact domain, email provider, AWS region, and budget not yet selected.

