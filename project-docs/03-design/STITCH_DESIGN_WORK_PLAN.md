# BugTrack Stitch Design Work Plan

**Status:** Planned; design handoff remains incomplete.  
**Approval basis:** Conditional approval of the existing desktop visual direction.  
**Scope:** Finish design assets and documentation for the existing documented MVP. This plan does not authorize implementation or change product scope/architecture.

**Current update:** Owner says DPLAN-001 is accepted. The route/semantics decision details were not supplied in this turn and are not present in local documentation; dependent screen work remains subject to the DPLAN-001 acceptance record being captured. DPLAN-002 evidence and DPLAN-003 component inventory are documented. DPLAN-004..DPLAN-008 are blocked for actual Stitch authoring/export because no Stitch session/source or responsive export files are available; `RESPONSIVE_DESIGN_SPEC.md` contains briefs only. DPLAN-021 aligns the AI sequence to post-persistence categorization and records unresolved contracts without approving them.

## Working sequence

Work in priority order. A dependency marked **Owner decision** must be resolved before designing the affected behavior. Use the accepted desktop direction as the baseline: dark app shell and persistent left navigation, purple/blue primary actions and semantic status colors, dense issue tables and Kanban, issue detail with metadata sidebar, and the Create Issue form direction. Existing loading, empty, and error layouts remain candidates subject to completion and review.

### Priority 0 — Resolve design inputs and shared foundations

| ID | Task | Dependencies | Acceptance criteria |
|---|---|---|---|
| DPLAN-001 | Confirm route and responsibility map for My Issues, Inbox, and Settings | Owner decision; PRD, user flows, API/permission documentation when available | Each view has a confirmed route/parent section, purpose, documented data dependencies, and existing product requirement. Inbox actions/read semantics and Settings responsibility are recorded only from approved requirements. Any unsupported behavior remains explicitly unresolved. No new product capability or permission is introduced. |
| DPLAN-002 | Capture evidence-based design token specification | Existing accepted desktop exports; owner confirmation for values not evidenced | `DESIGN_TOKENS.md` distinguishes measured raster colors/dimensions from layout observations, estimates, and unknowns; records repeated colors with source evidence; reviews cross-screen variation and exact contrast pairs; identifies items requiring owner/source confirmation. It is not complete as an implementation token contract until missing values and contrast concerns are resolved. |
| DPLAN-003 | Specify reusable components | DPLAN-002; supplied screen exports; responsive/interaction guidelines | `REUSABLE_COMPONENT_SPEC.md` covers the shell, buttons/icon buttons, fields, issue cards/table, status/priority, tabs/filters/search, dialogs, menus, notifications, and loading/empty/error/success patterns. Each entry records evidenced variants, states, responsive guidance, accessibility requirements, and screen references; non-evidenced variants and behavior are explicitly open. |

### Priority 1 — Complete the eight existing screens at tablet and mobile sizes

| ID | Task | Dependencies | Acceptance criteria |
|---|---|---|---|
| DPLAN-004 | Responsive Dashboard designs | DPLAN-002, DPLAN-003, Stitch authoring/export access | Source-linked desktop/tablet/mobile exports show navigation/layout adaptation and no overflow; loading, no projects, no issues, partial data failure, and loaded states are covered or explicitly marked not applicable with rationale. Current responsive file is only a preliminary brief. |
| DPLAN-005 | Responsive All Issues designs | DPLAN-002, DPLAN-003, Stitch authoring/export access | Source-linked desktop/tablet/mobile exports show deliberate table adaptation, usable search/filter/sort/pagination, and no accidental clipping; loading, empty project, no filter matches, API error, and applicable pending states are specified. URL/query behavior follows `SCREEN_SPECIFICATIONS.md`. |
| DPLAN-006 | Responsive Issue Detail designs | DPLAN-002, DPLAN-003, Stitch authoring/export access | Source-linked desktop/tablet/mobile exports preserve readable issue content and metadata access without overflow; loading, not found, forbidden, stale data, mutation pending/error, and applicable success states are specified for documented interactions. |
| DPLAN-007 | Responsive Kanban designs | DPLAN-002, DPLAN-003, Stitch authoring/export access | Source-linked desktop/tablet/mobile exports provide a touch- and keyboard-usable board with no overflow; loading, empty columns, move pending, and move failed/rollback are specified. Status changes follow documented workflow/permission rules only. |
| DPLAN-008 | Responsive Create Issue designs | DPLAN-002, DPLAN-003, documented Create Issue flow, Stitch authoring/export access | Source-linked desktop/tablet/mobile exports show a usable form and viewport-fit/scrolling behavior; default, validation, submit pending/duplicate prevention, server failure with preserved input, upload failure, and success are specified. No in-form AI suggestion appears. Categorization lifecycle states are designed in the post-creation issue context after DPLAN-021 contracts and owner surface review. All AI controls shown in current export are removed/flagged. |
| DPLAN-009 | Responsive My Issues designs | DPLAN-001, DPLAN-002, DPLAN-003 | Tablet/mobile exports and desktop baseline link to confirmed route and existing Issues behavior; loading, empty/no-match, error, and applicable pending/success states are specified. |
| DPLAN-010 | Responsive Inbox designs | DPLAN-001, DPLAN-002, DPLAN-003 | Tablet/mobile exports and state set follow confirmed Inbox semantics; loading, empty, error, pending/success where supported, focus/touch behavior, and data dependencies are documented without inferred actions. |
| DPLAN-011 | Responsive Settings designs | DPLAN-001, DPLAN-002, DPLAN-003 | Tablet/mobile exports match confirmed documented settings responsibility; loading, validation, pending, server error, success, and permission-denied states are documented where applicable. Unconfirmed areas are excluded. |

### Priority 2 — Design documented routes without PNG coverage

| ID | Task | Dependencies | Acceptance criteria |
|---|---|---|---|
| DPLAN-012 | Login and registration screens and states | DPLAN-002, DPLAN-003; auth requirements and verification policy | Login/register desktop, tablet, and mobile designs have source-linked references; fields, validation, pending, server error, success/navigation, disabled/focus, and applicable email-verification outcomes align with documented auth flows. Password reset/verification states are included only to the extent required by PRD/policy. |
| DPLAN-013 | Workspace selection and creation | DPLAN-002; workspace API/role requirements where available | Selection and first-workspace creation designs cover desktop/tablet/mobile and documented loading, no-workspace, validation, pending, error, success, and access cases; creator/admin behavior follows existing user flow, with no new role semantics. |
| DPLAN-014 | Project overview | DPLAN-002; project requirements and permissions | Desktop/tablet/mobile designs cover project metadata and documented navigation to issue list/board; loading, not found, forbidden, archived, and permitted edit/archive interactions are specified using existing role rules only. |
| DPLAN-015 | Workspace members and invitations | DPLAN-002; invitation flow and permissions in `USER_FLOWS.md` | Designs cover member/invitation management at desktop/tablet/mobile; documented invite validation, pending/error/success/expired/accepted outcomes and role visibility are represented without inventing additional actions or permissions. |

### Priority 3 — Interaction/accessibility handoff and closure review

| ID | Task | Dependencies | Acceptance criteria |
|---|---|---|---|
| DPLAN-016 | Accessibility and keyboard interaction specification | DPLAN-002; DPLAN-004..DPLAN-015 | Shared specification covers semantic labels, focus order/visible focus, keyboard operation, non-color status cues, contrast, reduced motion, touch targets, and responsive screen-reader behavior. Screen-specific exceptions and unresolved accessibility issues are listed; no behavior contradicts product rules. |
| DPLAN-017 | Screen-by-screen interaction and API dependency map | Confirmed API DTOs/permission matrix; DPLAN-001; DPLAN-004..DPLAN-015 | Every visible control on each screen maps to documented destination/action, role assumptions, API dependency, pending feedback, success reconciliation, error recovery, and relevant state. Unknown endpoint/permission behavior is marked unresolved and sent for owner/API clarification, not invented. |
| DPLAN-018 | State coverage and artifact audit | DPLAN-004..DPLAN-017 | Every screen has a state matrix covering applicable default, loading, empty/no-match, validation, pending, success, error, and permission-denied states; each not-applicable entry has rationale. All exports/source refs are indexed, and inventory matches `DESIGN_HANDOFF.md`. |
| DPLAN-019 | Owner review and design handoff closure | DPLAN-018 | Owner reviews the complete handoff and recorded exceptions; requested revisions are resolved or tracked. `DESIGN_HANDOFF.md` checklist is complete and owner approval is recorded before handoff is marked complete. This closes design only and does not authorize implementation. |
| DPLAN-020 | Index PNG exports and resolve source references | Supplied PNG folder; owner/Stitch source access | A manifest records every original filename, screen/state mapping confidence, dimensions, and local reference; generic names are cross-referenced without deleting/renaming source evidence. Stitch project/source URLs are added when provided. Missing external source access is explicit and does not block a useful local manifest. |
| DPLAN-021 | Align async AI categorization flow and UI contract | DSD-002..DSD-007; product, API, architecture, Issue Detail, and project-control docs | Approved eight-value category enum, requiredness, and historical backfill policy are reflected consistently. Audit storage/execution, ai_suggestions/outbox retention/deletion, exact error/idempotency behavior, regeneration/rate limits, retry/recovery thresholds, transaction/index feasibility, realtime invalidation details, and tenant isolation are specified and cross-linked. Do not mark complete until remaining owner/technical approvals are recorded and docs are consistent; no implementation authorization. |

## Review checkpoints

1. Owner resolves DPLAN-001; token/component documentation proceeds from accepted exports under DPLAN-002/DPLAN-003, with unknowns flagged for owner review. DPLAN-020 records available local evidence while awaiting source access.
2. Complete responsive Dashboard, All Issues, Issue Detail, Kanban, and Create Issue work after DPLAN-002 while DPLAN-001 remains open.
3. After DPLAN-001, complete responsive My Issues, Inbox, and Settings work.
4. Owner reviews the newly designed documented routes after DPLAN-012..DPLAN-015.
5. Owner reviews accessibility, interaction/API maps, state audit, and remaining exceptions before DPLAN-019.

## Explicit exclusions

- No implementation scaffolding, application code, or feature authorization.
- No new product behavior, permissions, routes, API contracts, or architecture decisions inferred from visual designs.
- No design handoff completion until all acceptance criteria and owner review requirements above are met.
- No substitution of generated mockups or manually altered desktop screenshots for actual Stitch tablet/mobile exports.
