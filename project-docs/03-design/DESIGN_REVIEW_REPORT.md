# BugTrack Stitch Design Review

**Review date:** 2026-12-20  
**Source reviewed:** all 34 PNG files in `stitch_layouts/`  
**Disposition:** current desktop visual direction conditionally approved by owner (DSD-001); individual screen handoff remains incomplete and no screen is marked implementation-ready.

## Review basis

All PNG exports were visually inspected in a contact sheet and identified by filename. Most are 1280 × 1024; exceptions include `bugtrack_all_issues_png.png` (1280 × 1048), `bugtrack_dashboard_png.png` (1280 × 1114), and `bugtrack_issue_detail_png.png` (976 × 1600). The tall issue-detail capture does not by itself document a responsive breakpoint or behavior. PNGs establish visual evidence only; they do not establish clickable behavior, keyboard behavior, exact tokens, or API contracts.

Compared against `SCREEN_SPECIFICATIONS.md`, `DESIGN_SYSTEM.md`, `RESPONSIVE_GUIDELINES.md`, `STITCH_DESIGN_GUIDE.md`, `UI_INTERACTION_RULES.md`, `MVP_SCOPE.md`, `PRD.md`, and `USER_FLOWS.md`.

## Approved elements

The owner conditionally accepted the following desktop visual direction, subject to all open handoff gaps being addressed before completion:

- Dark application shell, persistent left navigation, workspace identity at the top, and account identity at the bottom.
- Shared page header and consistent primary action placement.
- Purple/blue primary action treatment with semantic red error and green success cues.
- Dense issue tables and Kanban columns suited to desktop triage.
- Issue detail split between primary issue content/activity and a metadata sidebar.
- Create Issue form grouping, attachment area, and visible field/server error treatments.
- Loading skeletons and explicit empty/error panels for All Issues, Issue Detail, and Kanban.

## Problems to correct or resolve

1. **No responsive set.** Nearly all exports are 1280px wide. No documented tablet/mobile shell, breakpoint, table adaptation, touch target, board interaction, or overflow behavior is evidenced. The tall issue detail export does not settle this because responsive intent is undocumented.
2. **State coverage is uneven.** Dashboard, Inbox, and Settings have only one or loosely named exports; My Issues has variants but filenames are generic. Required loading, empty, error, permission-denied, and mutation states cannot be verified consistently for those screens.
3. **Interaction contracts are absent.** PNGs cannot specify focus-visible, hover/pressed, disabled, keyboard operation, confirmation, duplicate-submit prevention, optimistic rollback, filter URL persistence, or exact navigation outcomes. These are required by the UI interaction rules and issue workflows.
4. **Settings scope is unclear.** Settings exports show profile-like and error/validation variants, while MVP documentation emphasizes workspace, membership, and project configuration. Map the design to documented responsibilities and permissions; do not add features based only on screenshots.
5. **Inbox semantics need a documented contract.** The screen appears notification-oriented, which is within collaboration scope, but whether notifications are read/unread, filterable, or actionable is not established by docs or images.
6. **Design tokens are not captured.** The dark palette is apparent, but semantic color values, typography, spacing scale, radii, elevation, icon family, focus ring, and breakpoints are unspecified. Contrast cannot be confirmed from exports alone.
7. **Component reuse is implied rather than handed off.** Sidebar, header, buttons, filters, badges, avatars, issue rows/cards, empty/error panels, and form controls look shared; there is no canonical component/token inventory or variant rules.
8. **Artifact naming is ambiguous.** Thirteen `screen*.png` files are not self-describing and overlap with named exports. Their visual mapping is recorded below, but source links/version labels should be supplied.
9. **Create Issue AI/category handoff mismatch.** DSD-002..DSD-007 remove/flag in-form AI controls, require a category field on every issue, approve the eight-value enum and reliable-data-only historical backfill policy, and define Issue Detail persisted AI suggestion state with explicit accept/dismiss. Create Issue PNG lacks the now-required manual category states; Issue Detail PNG lacks AI lifecycle/realtime states. Detailed API/job/retention/deletion and audit-storage mechanics remain proposed; see `../02-architecture/AI_CATEGORIZATION_FLOW.md`.

## Missing requirements and handoff evidence

- Stitch project/source references and owner approval for each screen. No Stitch project file or code/CSS/component source was found; local PNG paths are indexed in `STITCH_EXPORT_INDEX.md`.
- Desktop, tablet, and mobile exports plus explicit breakpoint and overflow rules.
- State specifications and PNGs for Dashboard loading/empty/no-project/partial-data failure; Inbox loading/empty/error; Settings loading/success/error/permission denied; and My Issues loading/empty/no-match/error.
- Permission-denied states where routes or mutations are protected, including issue detail and settings actions.
- Focus, keyboard, disabled, and pending states for visible controls; accessible names and non-color status cues.
- Issue list empty-project versus no-filter-match distinction, pagination/loading behavior, and URL-persisted filters as documented.
- Kanban move-pending and move-failed/rollback states and keyboard/touch status changes.
- Issue detail stale-data and mutation-pending/error states; comment, attachment, assignment/status mutation feedback.
- Create Issue duplicate-submit, server validation mapping, preserved input after recoverable failure, and success navigation/result contract. Existing images do show submitting, validation, server, upload-failure, and success variants, but not all interaction details.
- Settings save success and permission behavior. Existing settings error/validation images do not establish confirmed server success.
- API dependency mapping and role assumptions per screen.
- Authentication, workspace selection/creation, project overview, and workspace member/invitation screens are required by existing handoff/product docs but absent from these exports. These are documentation coverage gaps, not proposed scope changes.

## Specific improvements

1. Keep the shared shell and current desktop visual direction as review candidates; provide a token sheet with measured values and contrast checks before implementation.
2. Add named, versioned exports for each screen/state and include the Stitch reference. Rename or index generic `screen*.png` exports.
3. For each of the eight screens, add a state matrix mapping default, loading, empty/no-match, validation, pending, success, error, permission denied, and relevant keyboard/focus/disabled behavior. Mark states not applicable only with product rationale.
4. Add tablet/mobile designs following existing responsive guidelines: adaptive navigation, usable tables, touch-friendly board operations, no page overflow, and viewport-fitting forms/dialogs.
5. Document every visible control with destination/action, role gate, API dependency, pending feedback, and failure recovery. Treat screenshots as visual references, not interaction definitions.
6. Confirm which Settings capabilities correspond to documented profile/workspace/project/membership requirements and use existing role rules; do not infer further scope from the screens.
7. Complete the unrepresented documented routes before implementation handoff: login/register and related auth states, workspace selection/creation, project overview, and team/member/invitation management.

## Final screen and state inventory

| Screen | Actual PNGs reviewed | State coverage evident in exports | Handoff status |
|---|---|---|---|
| Dashboard | `bugtrack_dashboard_png.png` | Loaded only | Incomplete; no responsive or required data states |
| All Issues | `bugtrack_all_issues_png.png`; `bugtrack_all_issues_loading_png.png`; `bugtrack_all_issues_empty_png.png`; `bugtrack_all_issues_error_png.png` | Loaded, loading, empty, error | Partial; distinguish empty project/no matches, document filters/pagination/responsive behavior |
| Issue Detail | `bugtrack_issue_detail_png.png`; `bugtrack_issue_detail_loading_png.png`; `bugtrack_issue_detail_empty_png.png`; `bugtrack_issue_detail_error_png.png` | Loaded, loading, empty, error | Partial; detail capture is 976 × 1600; stale/forbidden and mutation states missing |
| Kanban Board | `bugtrack_kanban_board_png (1).png`; `bugtrack_kanban_board_loading_png.png`; `bugtrack_kanban_board_empty_png.png`; `bugtrack_kanban_board_error_png.png` | Loaded, loading, empty, error | Partial; pending/failed move, keyboard/touch, and responsive behavior missing |
| Create Issue | `bugtrack_create_issue_png.png`; `bugtrack_create_issue_submitting_png.png`; `bugtrack_create_issue_validation_error_png.png`; `bugtrack_create_issue_server_error_png.png`; `bugtrack_create_issue_upload_failure_png.png`; `bugtrack_create_issue_success_png.png` | Default, submitting, validation error, server error, upload failure, success | Strongest state coverage; responsive, focus/disabled, preservation, and navigation contracts missing |
| My Issues | `bugtrack_my_issues_png.png`; `screen (7).png`; `screen (9).png`; `screen (11).png`; `screen (13).png` | Loaded, no assigned issues, error, loading, no matching filter results | Partial; generic mappings need Stitch validation and responsive behavior |
| Inbox | `bugtrack_inbox_png.png`; `screen.png`; `screen (1).png`; `screen (3).png`; `screen (5).png` | Loaded, empty/no notifications, error, loading, empty variant | Partial; generic mappings need Stitch validation; interaction semantics undocumented |
| Settings | `screen (14).png`; `screen (15).png`; `screen (16).png`; `screen (17).png`; `screen (18).png` | Profile/default, save success, saving/pending, error, validation error | Partial; clarify documented responsibility and add responsive/permission behavior |

### Remaining generic exports

All 13 generic exports were reviewed: `screen (1).png`, `(3)`, `(5)`, `(7)`, `(9)`, `(11)`, `(13)`, `(14)`, `(15)`, `(16)`, `(17)`, `(18)`, and `screen.png`. The mapping above is based on visible screen content; retain generic filenames as source evidence until owner or Stitch source confirms canonical names. Together with 21 named exports, the folder contains 34 PNGs. Full filename/dimension mapping is in `STITCH_EXPORT_INDEX.md`.

### Documented screens not represented in this ZIP

Login, Register, Workspace selector, Project overview, and Workspace members/invitations are in `DESIGN_HANDOFF.md` and/or product requirements but have no PNG in this export set. Their design handoff remains pending.

## Approval gate

The owner conditionally approved the desktop visual direction; see DSD-001. The remaining report findings are required design work and must be addressed before the design handoff is complete. No architecture or product-scope change is proposed. Implementation remains blocked under existing project rules until separate explicit owner authorization.

### Responsive execution status

The current workspace has no connected Stitch authoring/export tool or editable Stitch source. The local folder contains the 34 desktop PNG exports indexed in `STITCH_EXPORT_INDEX.md`, with no tablet/mobile exports. Preliminary briefs exist in `RESPONSIVE_DESIGN_SPEC.md`, but DPLAN-004..DPLAN-008 remain blocked; no responsive screen is approved or marked complete. The All Issues stray glyphs also require correction in the unavailable source and a clean re-export.
