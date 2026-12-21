# Design Handoff Register

Use one entry per approved Stitch screen. Do not mark a screen ready for implementation until the handoff fields are complete.

| Screen ID | Screen | Route | Stitch reference | Responsive variants | Interaction spec | API dependencies | Approval |
|---|---|---|---|---|---|---|---|
| DES-001 | Login | `/login` | Pending | Pending | Pending | Auth | Pending |
| DES-002 | Register | `/register` | Pending | Pending | Pending | Auth | Pending |
| DES-003 | Dashboard | `/dashboard` | `stitch_layouts/bugtrack_dashboard_png.png` | Desktop only; tablet/mobile pending | Loaded only; see `DESIGN_REVIEW_REPORT.md` | Analytics | Conditional desktop direction; screen handoff pending |
| DES-004 | Workspace selector | `/workspaces` | Pending | Pending | Pending | Workspaces | Pending |
| DES-005 | Project overview | `/projects/:projectId` | Pending | Pending | Pending | Projects | Pending |
| DES-006 | All Issues / Issue list | `/projects/:projectId/issues` | `stitch_layouts/bugtrack_all_issues*.png` (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Loaded/loading/empty/error; incomplete | Issues | Conditional desktop direction; screen handoff pending |
| DES-007 | Kanban board | `/projects/:projectId/board` | `stitch_layouts/bugtrack_kanban_board*.png` (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Loaded/loading/empty/error; move pending/failure missing | Issues | Conditional desktop direction; screen handoff pending |
| DES-008 | Issue detail | `/issues/:issueId` | `stitch_layouts/bugtrack_issue_detail*.png` (see `STITCH_EXPORT_INDEX.md`) | Desktop capture plus tall capture; responsive variant not confirmed | Persisted loading/pending/available/failed/accepted/dismissed plus accept/dismiss mutation states required; current PNGs do not evidence these | Issues/comments/activity; proposed persisted suggestion read/actions; owner-approved realtime invalidation followed by refetch; detailed payload pending review | Conditional desktop direction; screen handoff pending |
| DES-009 | Notifications / Inbox | `/notifications` | `stitch_layouts/bugtrack_inbox_png.png` + generic variants (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Loaded/loading/empty/error visuals; semantics and generic state mapping need confirmation | Notifications | Conditional desktop direction; screen handoff pending |
| DES-010 | Workspace members | `/team` | Pending | Pending | Pending | Memberships | Pending |
| DES-011 | My Issues | Route pending confirmation | `stitch_layouts/bugtrack_my_issues_png.png` + generic variants (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Loaded/no assigned/no match/loading/error visuals; generic mapping needs source validation | Issues | Conditional desktop direction; route and screen handoff pending |
| DES-013 | Settings | Route/section mapping pending | Generic `screen*.png` variants (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Profile/default/saving/success/validation/error visuals; responsibility mapping pending | Settings dependencies to map | Conditional desktop direction; screen handoff pending |
| DES-014 | Create Issue | Route pending confirmation | `stitch_layouts/bugtrack_create_issue*.png` (see `STITCH_EXPORT_INDEX.md`) | Desktop only; tablet/mobile pending | Required manual category from DSD-006 enum; no in-form AI suggestion. Default/submitting/category validation/server/upload failure/success. Categorization is post-persistence; lifecycle states are on Issue Detail. | Issues/attachments; category-required create contract; post-persistence categorization; proposed suggestion API and state delivery details pending review | Conditional form direction; screen handoff pending |

The supplied screens and actual PNG/state coverage are reviewed in `DESIGN_REVIEW_REPORT.md`; original files and dimensions are indexed in `STITCH_EXPORT_INDEX.md`. Evidence-based token and component inventories are in `DESIGN_TOKENS.md` and `REUSABLE_COMPONENT_SPEC.md`. Preliminary responsive briefs are in `RESPONSIVE_DESIGN_SPEC.md`; they are not tablet/mobile Stitch exports. See `STITCH_DESIGN_WORK_PLAN.md` for sequenced tasks and acceptance criteria. The route candidates above are not confirmed product decisions; resolve them against existing product/API documentation before designing affected behavior.

## Conditional owner approval

**Decision:** Conditional approval of the current desktop visual direction (recorded as DSD-001 in `../07-project-control/DECISION_LOG.md`).

**Conditionally accepted desktop direction:** dark application shell and persistent left navigation; purple/blue primary actions and semantic status colors; dense issue tables and Kanban layout; issue detail content with metadata sidebar; Create Issue form direction; existing loading, empty, and error designs as candidates.

**Category and AI scope (DSD-002..DSD-009):** every issue requires a category separate from issue type. The eight category values and `OTHER` fallback are approved; the field must appear as a required manual selection in Create Issue and issue editing. Manual and AI use the same enum. Create Issue has no AI suggestion; Issue Detail reads persisted suggestions and refetches after realtime invalidation. Users with issue-edit permission may accept/dismiss/regenerate; dismissal is permanent per suggestion. Regeneration is user-triggered, never automatic; PENDING/AVAILABLE block it and ACCEPTED/DISMISSED/FAILED permit it. Archived issues are read-only for AI categorization. Retries reuse a generation; explicit regeneration creates another; accept/dismiss use dedicated endpoints. Historical backfill policy is approved; migration execution, audit storage, and technical API/operational validation remain open; see `../02-architecture/AI_CATEGORIZATION_FLOW.md`.

This accepts the visual direction for continued design work. It does not approve individual screens as implementation-ready and does not complete the handoff. All findings and gaps in `DESIGN_REVIEW_REPORT.md` must be addressed before handoff completion.

## Unresolved design requirements

- Tablet and mobile variants for each of the eight supplied screens, with breakpoints and no-overflow behavior.
- Complete screen/state coverage, including applicable loading, empty/no-match, validation, pending, success, error, and permission-denied cases.
- Confirmed routes/responsibilities for My Issues, Inbox, and Settings; no behavior or permissions may be inferred.
- Missing documented screen designs: Login, Register, Workspace selection/creation, Project overview, Workspace members/invitations.
- Design token values, reusable component variants, accessibility/keyboard behavior, and screen-by-screen interaction/API dependency maps.
- Canonical file/state names and Stitch source references for all exports.
- Source-driven tablet/mobile exports for Dashboard, All Issues, Issue Detail, Kanban, and Create Issue; the current responsive file contains preliminary briefs only.
- Access to an editable Stitch project/session and export capability. The current workspace contains no responsive PNGs or external Stitch source reference.
- Contrast verification for every button variant and interaction state; current evidence covers only a sample default primary button.
- Source correction/re-export for the stray bottom-edge glyphs in `bugtrack_all_issues_png.png`; the source is not available to edit.
- Replace the current Create Issue AI controls in the Stitch source with no in-form AI suggestion; export updated desktop/state variants when source access is restored.
- Design Issue Detail categorization pending, available, failed, accepted, and dismissed states against persisted state; add realtime invalidation/refetch feedback and accept/dismiss pending/conflict/error states after contract review.
- Resolve the remaining DPLAN-021 schema/retention/deletion, technical validation of conditionally approved DTO/error/idempotency/regeneration/quota contracts, transaction/outbox, worker recovery, archive-versus-pending-job behavior, and event revision details before implementation handoff. Category taxonomy and requiredness are approved; no conditional technical detail is marked fully finalized.
- Owner review of completed designs and explicit handoff approval.

See `STITCH_DESIGN_WORK_PLAN.md` for task dependencies, acceptance criteria, priorities, and review checkpoints.

## Handoff checklist
- [ ] Stitch source/reference linked.
- [ ] Approved screenshot/export attached.
- [ ] Component and token inventory documented.
- [ ] All visible controls have defined behavior.
- [ ] Loading/empty/error/success states designed.
- [ ] Responsive behavior documented.
- [ ] Accessibility reviewed.
- [ ] API dependencies mapped.
- [ ] Owner approved.

## Current review status

- PNG review completed on 2026-12-20; see `DESIGN_REVIEW_REPORT.md`.
- Desktop visual direction conditionally approved by the owner; see DSD-001.
- Individual screens are not marked implementation-ready. Responsive variants, complete state/interaction handoff, source references, and final owner review remain pending.
- DPLAN-004..DPLAN-008 are blocked pending Stitch authoring/export access; preliminary briefs are not responsive designs.
- Design handoff is incomplete. Implementation remains blocked pending separate explicit owner authorization.
