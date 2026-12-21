# Task Tracker

Statuses: `TODO`, `IN_PROGRESS`, `BLOCKED`, `IN_REVIEW`, `DONE`. Only use `DONE` after Definition of Done is satisfied.

| ID | Task | Status | Dependency | Notes |
|---|---|---|---|---|
| DOC-001 | Review project blueprint | TODO | — | Owner approval |
| DOC-002 | Finalize detailed database indexes/constraints | TODO | DOC-001 | Include atomic issue counter |
| DOC-003 | Finalize endpoint DTOs and permission matrix | TODO | DOC-001 | OpenAPI-ready |
| DES-001 | Create app shell in Stitch | TODO | DOC-001 | Include responsive variants |
| DES-002 | Design authentication screens | TODO | DES-001 | Include validation/error states |
| DES-003 | Design dashboard and workspace screens | TODO | DES-001 | Live-data states |
| DES-004 | Design project and issue list screens | TODO | DES-001 | Filters/search |
| DES-005 | Design issue detail and Kanban | TODO | DES-001 | All interactions |
| DES-006 | Complete design handoff | BLOCKED | DPLAN-001..DPLAN-020 | Roll-up task; close only after design work plan acceptance criteria and DPLAN-019 owner review |
| DES-007 | Review supplied Stitch PNGs and record consolidated gaps | DONE | DES-001 | 34 PNGs reviewed; desktop visual direction conditionally approved; handoff completion remains pending |
| DPLAN-001 | Confirm route and responsibility map for My Issues, Inbox, and Settings | IN_REVIEW | DES-007 | Owner says accepted; acceptance details are not present in this turn/repo docs. Preserve owner acceptance; capture mapping before dependent screen design is finalized |
| DPLAN-002 | Capture evidence-based design token specification | IN_PROGRESS | Accepted exports; owner confirmation for unevidenced values | `DESIGN_TOKENS.md` records measured colors/dimensions, estimates, unknowns, contrast pairs, and source gaps; not final implementation tokens |
| DPLAN-003 | Specify reusable components | DONE | DPLAN-002 evidence; supplied exports and guidelines | Evidence-based component inventory in `REUSABLE_COMPONENT_SPEC.md`; unsupported variants/behaviors explicitly marked open |
| DPLAN-004 | Responsive Dashboard design and states | BLOCKED | DPLAN-002,DPLAN-003; Stitch authoring/export access | Responsive brief exists; actual tablet/mobile exports unavailable |
| DPLAN-005 | Responsive All Issues design and states | BLOCKED | DPLAN-002,DPLAN-003; Stitch authoring/export access | Responsive brief exists; actual tablet/mobile exports unavailable; source artifact needs correction |
| DPLAN-006 | Responsive Issue Detail design and states | BLOCKED | DPLAN-002,DPLAN-003,DPLAN-021; Stitch authoring/export access | AI suggestion states now scoped to Issue Detail; actual tablet/mobile exports unavailable and technical proposals still need approval |
| DPLAN-007 | Responsive Kanban design and states | BLOCKED | DPLAN-002,DPLAN-003; Stitch authoring/export access | Responsive brief exists; actual tablet/mobile exports unavailable |
| DPLAN-008 | Responsive Create Issue design and states | BLOCKED | DPLAN-002,DPLAN-003,DPLAN-021; Stitch authoring/export access | No in-form AI suggestion; post-creation lifecycle design depends on DPLAN-021 contract decisions; actual tablet/mobile exports unavailable |
| DPLAN-009 | Responsive My Issues design and states | TODO | DPLAN-001,DPLAN-002,DPLAN-003 | Tablet/mobile after route confirmation |
| DPLAN-010 | Responsive Inbox design and states | TODO | DPLAN-001,DPLAN-002,DPLAN-003 | Tablet/mobile after semantics confirmation |
| DPLAN-011 | Responsive Settings design and states | TODO | DPLAN-001,DPLAN-002,DPLAN-003 | Tablet/mobile after responsibility confirmation |
| DPLAN-012 | Login/register screens and states | TODO | DPLAN-002,DPLAN-003; auth requirements | Responsive auth handoff; documented auth states |
| DPLAN-013 | Workspace selection and creation | TODO | DPLAN-002,DPLAN-003; workspace requirements | Responsive design and documented states/role behavior |
| DPLAN-014 | Project overview | TODO | DPLAN-002,DPLAN-003; project requirements | Responsive design and documented access/states |
| DPLAN-015 | Workspace members and invitations | TODO | DPLAN-002,DPLAN-003; invitation flow/permissions | Responsive design and documented invitation states |
| DPLAN-016 | Accessibility and keyboard interaction specification | TODO | DPLAN-002,DPLAN-004..DPLAN-015 | Shared and screen-specific keyboard/accessibility spec |
| DPLAN-017 | Screen-by-screen interaction and API dependency map | TODO | Confirmed API/permission docs; DPLAN-001,DPLAN-004..DPLAN-015 | Every visible control mapped; unknowns flagged |
| DPLAN-018 | State coverage and artifact audit | TODO | DPLAN-004..DPLAN-017 | Complete applicable state matrix and source-linked inventory |
| DPLAN-019 | Owner review and design handoff closure | TODO | DPLAN-018 | Owner review complete; close design handoff only, no implementation authorization |
| DPLAN-020 | Index PNG exports and resolve source references | DONE | Supplied PNG folder | `STITCH_EXPORT_INDEX.md` records 34 original filenames, dimensions, local paths, and mapping confidence. External Stitch URLs remain unavailable and are flagged for owner access |
| DPLAN-021 | Align asynchronous AI categorization flow and UI contract | IN_PROGRESS | DSD-002..DSD-020; product, API, architecture, security, Issue Detail and project-control docs | DSD-012 approves Node 24 LTS only, with latest-supported patch at eventual implementation and driver 7.9.1+ within 7.9.x; Node 26 compatibility is unconfirmed. DSD-014 sets absolute $0/month ceiling for dev/prod, including compute/storage/backups/data transfer; no paid services, overages, or time-limited credits. DSD-013's M10 baseline is superseded on cost; Flex is excluded. DSD-015 classifies as demo/portfolio, with no production availability/RPO/RTO guarantees, non-sensitive demo data only, and all security/authentication/workspace isolation intact. DSD-016 conditionally approves Atlas Free as database design baseline; transaction/index feasibility is unverified. Free has 0.5 GB combined data/index, 500 connections, 100 ops/sec, 30-day inactivity pause; paid optional backup is excluded at $0. Atlas manages Free's version/FCV, so 8.0/FCV 8.0 cannot be pinned. DSD-017 retains Mongoose 9.13.6 and driver 7.9.1+ within 7.9.x as conditional candidates; before implementation recheck security advisories/latest patches, current Atlas Free server version, and Node 24 compatibility; out-of-range fixes require a new owner decision. DSD-018 defers paid OpenAI only for the $0 demo; AI remains MVP, manual categories work fully, Issue Detail shows a clear unavailable notice, and disabled provider creates no AI jobs/outbox/quota/pending suggestions. No replacement provider approved. DSD-019 authorizes docs-only queue/worker evaluation. DSD-020 conditionally approves Atlas Free MongoDB-backed durable job/outbox polling for job transport only; worker may run in API process. Proposed lease/fencing, five-attempt retry, terminal failure, duplicate-safety and configurable polling contract require technical validation. Hosting, other Redis uses, Socket.IO adapter, and email provider remain open. Mailpit is the local email-capture proposal; Render Free blocks SMTP 25/465/587, while Resend free API requires a verified sender domain for arbitrary recipients. `mongodump`/restore remains an unrun proposal. AWS Fargate/ALB, ElastiCache, and S3 conflict with $0; paid OpenAI execution is deferred without provider replacement. Region, export/restore decision, transaction/index/session validation, HMAC, quota/provider, archive-job and retention conditions remain open. DSD-006..020 preserved; hard deletion remains unapproved; no implementation/database/cloud changes authorized |
| PLAN-001 | Break MVP roadmap into implementation tickets | TODO | DOC-002,DOC-003,DES-006 | Add estimates/dependencies |
| DEV-001 | Create monorepo foundation | DONE | Phase 1 authorization (DSD-021) | Local Phase 1 scaffold and dependency checks committed; DSD-017 recheck recorded, pnpm 12.30.1 enabled via Corepack |
| DEV-002 | Configure local MongoDB replica set | DONE | DEV-001 | MongoDB 9.0.9 isolated on 127.0.0.1:27018; lifecycle and status verified; existing 27017 standalone left unchanged |
| DEV-003 | Implement local authentication API | DONE | DEV-002 | Registration, verification tokens/outbox, login/logout, session expiry, CSRF, rate limits; MongoDB-backed integration tests pass |
| DEV-004 | Connect authentication UI | IN_REVIEW | DEV-003,DPLAN-012 | Register/login/verification/logout UI is connected and captured-email browser E2E passed; owner visual review remains open |
| DEV-005 | Install and integrate local Mailpit | DONE | DEV-003,DEV-004 | Mailpit v1.35.1 installed from official release; checksum-verified user-local installer, loopback-only lifecycle commands, SMTP configuration, and browser checks for delivered, expired, and reused links are complete |

Update this table after each task. Add rows rather than deleting history; move completed work to a dated archive if the table becomes large.

Detailed dependencies and acceptance criteria for DPLAN-001..DPLAN-020 are maintained in `project-docs/03-design/STITCH_DESIGN_WORK_PLAN.md`. Conditional desktop visual approval does not unblock implementation.
