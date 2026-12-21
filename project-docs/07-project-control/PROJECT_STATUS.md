# Project Status

**Overall status:** Scoped Phase 1 local implementation; broader planning and design handoff continue.
**Application implementation:** Not started.  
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
Phase 1 local repository foundation and Register/Login/Logout, including email verification. DSD-021 records the approved local database topology and session/cookie policy; DPLAN-021 remains IN_PROGRESS.

## Completed
- Initial product concept and stack selected.
- High-level architecture and MVP boundary documented.
- AI-agent rules and project-control templates prepared.
- Current desktop visual direction conditionally approved (DSD-001); prioritized design work plan documented. Design handoff is not complete.

## Pending before coding
- Owner review of this blueprint.
- Detailed final database/API contracts.
- All outstanding conditions in `project-docs/03-design/DESIGN_REVIEW_REPORT.md`: eight-screen tablet/mobile designs, missing documented screens, states, interaction/API mapping, design tokens/components, accessibility/keyboard specification, source references, and final owner review. Track work in `project-docs/03-design/STITCH_DESIGN_WORK_PLAN.md`.
- Owner/Stitch confirmation for unevidenced token values, responsive variants, source-specific component states, and primary-action contrast across all variants/states.
- The Create Issue PNG still shows the old in-form AI action; editable source is unavailable, so it cannot yet be corrected/re-exported. Responsive tasks remain blocked pending Stitch source and exports.
- DPLAN-021 conditions remain: audit tombstone minimization/pseudonymization and workspace-deletion handling; privacy/operational validation of provisional backup periods; S3 version/delete-marker/object-lock behavior; restore replay/tenant checks; and approval of the hard-delete cascade state machine. Exact API/job/realtime/transaction proposals remain open. See `RETENTION_AND_DELETION_PROPOSAL.md` and conditional log entry `PROP-021-RET-001`. DSD-006/DSD-007 remain unchanged and approved.
- DSD-010/011 conditional API approval requires technical validation of DTO/error consistency, transaction and unique-index feasibility, quota storage/provider budget, and the operational margin for previous HMAC secrets. `PROP-021-IDEM-001` is conditionally approved; its implementation and database feasibility are not. DSD-008's 24-hour idempotency-record retention period remains approved. DSD-009 regeneration UI and state eligibility are accepted.
- `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md` documents official platform capabilities and constraints. It does not verify the actual Atlas deployment, and no index creation or transaction test was run.
- DSD-012 approves Node.js 24 LTS as DPLAN-021 runtime baseline only. Use the latest supported 24.x security patch when implementation is authorized. Require MongoDB Node driver 7.9.1 or later within 7.9.x; ~7.9 alone is insufficient without verified/enforced resolution. Node 26 compatibility is unconfirmed, not incompatible; revisit before implementation or before Node 24 nears end of life. Atlas tier/topology, MongoDB Server/FCV, Mongoose 9.13.6, and other dependency choices remain proposals, not deployment facts. Exact driver resolution is unknown because no lockfile exists. DPLAN-021 remains IN_PROGRESS.
- Stitch project/session access and export capability to produce and inspect the required tablet/mobile PNGs.
- Design tokens and interaction states.
- Task breakdown and dependencies.
- Phase 1 local implementation is authorized under DSD-021. All other phases, Atlas/cloud resources, paid services, and deployment remain unauthorized.

## DPLAN-021 runtime, Atlas, cost, and classification decisions (DSD-012/DSD-017)

Node.js 24 LTS is approved as the runtime baseline only. At eventual implementation authorization, use the latest supported 24.x security patch. Require MongoDB Node driver 7.9.1 or later within 7.9.x; `~7.9` alone is insufficient without verified/enforced dependency resolution. Node 26 compatibility is unconfirmed, not incompatible; revisit before implementation or before Node 24 nears end of life. Atlas tier/topology, MongoDB Server/FCV, Mongoose 9.13.6, and other dependency choices remain proposals. Exact transitive driver resolution is unknown because no lockfile exists. DPLAN-021 remains IN_PROGRESS.

DSD-014 sets the monthly cost ceiling to $0 for development and production, including compute, storage, backups, and data transfer; it disallows paid services, paid overages, and time-limited credits. DSD-013's M10 design baseline is superseded on cost; its history and M30+ scale-up conditions remain recorded, but M10 does not fit. Flex is excluded. Atlas Free is the only current Atlas candidate for evaluation, not approved. Official docs indicate transactions exist on supported MongoDB versions but do not validate this exact BugTrack transaction/index workload; Free has a 0.5 GB combined data/index limit, max 500 connections, 100 operations/sec, inactivity pause at 30 days, and no backup within $0. Free's optional preview backup costs money. Without separately stored backup, no bounded RPO/RTO is supportable; recommend demo/portfolio classification. AWS runtime/ALB, ElastiCache, S3, and OpenAI API conflict with $0. Do not change or remove those choices without owner approval.

DSD-015 accepts demo/portfolio classification with no production availability/RPO/RTO guarantees, non-sensitive demo data only, and full security/authentication/workspace isolation. Evaluate `mongodump` to a laptop and restore steps as an unapproved, unexecuted proposal. DSD-016 conditionally approves Atlas Free as the database design baseline subject to all DSD-015 limits. Atlas Free currently runs MongoDB 8.0 but Atlas manages version upgrades and FCV; owner-controlled pinning of 8.0/FCV 8.0 is unavailable. Official compatibility docs list Mongoose 9.13.6 and Node driver 7.9.1+ within 7.9.x as compatible with MongoDB 9.0, but BugTrack runtime compatibility and actual transaction/index feasibility remain unverified. No cluster creation or implementation is authorized. DPLAN-021 stays IN_PROGRESS.

DSD-017 retains Mongoose 9.13.6 and the DSD-012 MongoDB Node driver requirement (7.9.1 or later within 7.9.x) as conditional candidates only. Official driver release notes currently list 7.10.0 as latest and security fixes in 7.9.0/7.9.1; the official compatibility matrix lists driver 7.x through 7.10 as compatible with Node 24. Before implementation, recheck security advisories, latest patches, the Atlas Free managed server version, and Node 24 compatibility. If a newer fix falls outside approved ranges, return to the owner. No installation is authorized.

DSD-018 defers paid OpenAI API execution in the $0 demo until the owner explicitly approves a no-cost provider. AI categorization remains in MVP and prior AI decisions are preserved. Manual category selection/editing must fully work without a provider. When unavailable, Issue Detail says “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” It shows no fake/sample suggestion or AI action, and the disabled deployment creates no job, outbox, quota consumption, or PENDING suggestion. No replacement provider or implementation is approved.

DSD-019 authorized documentation-only comparison of three $0 job arrangements. DSD-020 conditionally approves MongoDB-backed durable job/outbox polling on Atlas Free for job transport only, with a worker inside the API allowed. The baseline requires leases/fencing, bounded retries, a terminal failed state, duplicate-safe handlers, configurable modest polling, and expiry checks for email/reset links. Proposed values and Atlas feasibility remain to be validated. Hosting, other Redis uses, Socket.IO adapter, and email provider remain undecided; no implementation or resource creation is approved.

The $0 account-email review found Mailpit suitable for local capture. Render Free blocks SMTP ports 25/465/587. Resend's free tier may send through HTTPS but requires a verified domain for arbitrary recipients; no domain/provider is approved. `PHASE_1_LOCAL_AUTH_PLAN.md` covers local Register/Login/Logout only; DSD-021 resolves implementation authorization, MongoDB topology, and session expiry. Mailpit installation is deferred, so captured-email end-to-end verification is still blocked.

## Current blockers
- Desktop visual direction is conditionally approved; all handoff conditions remain open. Conditional design approval does not authorize implementation.
- Exact domain, email provider, AWS region, and budget not yet selected.

