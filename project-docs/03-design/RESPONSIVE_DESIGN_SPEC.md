# Responsive Design Briefs — Existing Five Screens

**Status:** Blocked for actual Stitch authoring/export; preliminary design briefs only.  
**Evidence:** Current desktop PNGs plus `RESPONSIVE_GUIDELINES.md` and `SCREEN_SPECIFICATIONS.md`.  
**Limitation:** No tablet/mobile PNG, Stitch source, breakpoint, CSS, or responsive prototype is available. The layouts below are proposals for the next Stitch pass, not confirmed product behavior. DPLAN-004..DPLAN-008 remain blocked until actual tablet/mobile exports can be created and reviewed against their acceptance criteria.

## Execution blocker

The current workspace exposes no Stitch authoring/export tool or connected design session. `stitch_layouts/` contains the existing PNG exports only. No editable Stitch project, source URL, CSS, component library, or tablet/mobile exports were found. Therefore no actual Stitch variant was created or exported in this task. The design briefs below remain preparatory guidance and must not be represented as completed responsive design work.

## Shared responsive constraints from project documentation

- Desktop keeps the persistent sidebar and full issue table/board.
- Tablet uses a collapsible sidebar, adaptive columns, and usable issue detail.
- Mobile uses compact navigation and stacked content; issue tables need a deliberate presentation; Kanban needs a touch-usable presentation or alternative.
- Avoid page overflow; controls need touch-friendly hit areas; dialogs fit viewport height and scroll.
- Exact breakpoints and interaction details are not supplied and must be extracted/approved in Stitch.

## Dashboard — DPLAN-004

**Source:** `bugtrack_dashboard_png.png` (1280 × 1114). Desktop has 4 summary cards, chart plus recent activity, assigned issue table, and project progress cards.

| View | Preliminary layout brief (owner/Stitch confirmation required) |
|---|---|
| Tablet | Collapse navigation per shared guideline. Adapt summary/progress cards to available columns. Keep chart and recent activity readable without horizontal page overflow; exact side-by-side vs stacked arrangement needs visual review. |
| Mobile | Use compact navigation and stack summary cards, chart/activity, assigned issues, and project progress. Define a deliberate chart label/legend treatment and avoid squeezing the issue table; exact card/row treatment needs visual review. |

**State coverage to design:** loaded; loading skeleton; no projects; no issues; partial data failure. The only supplied Dashboard export is loaded. No data should be fabricated for the rendered state.

## All Issues — DPLAN-005

**Sources:** `bugtrack_all_issues_png.png`, `bugtrack_all_issues_loading_png.png`, `bugtrack_all_issues_empty_png.png`, `bugtrack_all_issues_error_png.png` (desktop captures).

| View | Preliminary layout brief (owner/Stitch confirmation required) |
|---|---|
| Tablet | Collapsible navigation. Retain list/Kanban switch, search and filters; provide an explicit table width strategy rather than clipping. The current screenshot's columns may need a horizontal table region; exact priority columns and filter grouping require owner review. |
| Mobile | Compact navigation. Present search/filter/sort access without overflow and give issue rows a deliberate mobile layout. Horizontal table scrolling vs a compact row/card presentation is an unresolved design choice; preserve filter and pagination behavior from the screen specification. |

**State coverage to design:** loading, empty project, no filter matches, API error, loaded; specify pending interactions for search/filter/pagination only after their interaction contract is documented. Supplied exports show loaded/loading/empty/error, but empty project vs no matches is not distinguished.

## Issue Detail — DPLAN-006

**Sources:** `bugtrack_issue_detail_png.png` (976 × 1600), plus loading, empty, and error exports. The taller export alone does not establish mobile intent.

| View | Preliminary layout brief (owner/Stitch confirmation required) |
|---|---|
| Tablet | Collapsible navigation and adaptive content/metadata columns. Keep issue content primary and metadata reachable; exact collapse point and panel placement need Stitch validation. |
| Mobile | Compact navigation and stacked issue content/metadata sections. Define access to comments/activity and issue actions without relying on a desktop sidebar; confirm with product interaction rules and Stitch. |

**State coverage to design:** loading, not found, forbidden, stale data, mutation pending/error, and applicable success feedback. Supplied named exports show loaded/loading/empty/error but do not establish all required detail states.

## Kanban Board — DPLAN-007

**Sources:** `bugtrack_kanban_board_png (1).png`, loading, empty, and error exports.

| View | Preliminary layout brief (owner/Stitch confirmation required) |
|---|---|
| Tablet | Collapsible navigation and adaptive visible columns. Document horizontal board navigation if needed; keep issue identity and status legible. |
| Mobile | Compact navigation and a touch-usable board or a documented alternative presentation. The responsive guideline explicitly permits an alternative; choose only after owner review. Provide a non-drag status-change path for keyboard/touch accessibility. |

**State coverage to design:** loading, empty columns, loaded, move pending, move failed with rollback. Supplied exports show loading/empty/error/loaded but not move mutation states.

## Create Issue — DPLAN-008

**Sources:** `bugtrack_create_issue_png.png`, submitting, validation error, server error, upload failure, and success exports. Desktop form has a main form and a right-side AI assistant panel. Per DSD-002..DSD-005, remove/flag all in-form AI controls, including categorization: issue persistence precedes job enqueueing, and suggestions appear from persisted state on Issue Detail. Users with issue-edit permission may accept or dismiss; retries reuse generation and regeneration is explicit. Detailed category/API values remain subject to approval; see `../02-architecture/AI_CATEGORIZATION_FLOW.md`.

| View | Preliminary layout brief (owner/Stitch confirmation required) |
|---|---|
| Tablet | Collapse navigation and adapt the main form to available width. No AI suggestion panel appears in the form. Post-creation suggestion placement belongs to the issue context and requires owner/API review. |
| Mobile | Compact navigation and single-column, scrollable form. Keep primary submit actions reachable and preserve attachment access. No in-form AI suggestion; post-creation suggestion states are specified with the issue context after contract decisions. |

**State coverage to design:** default with required category selection, category/field validation, submit pending/duplicate prevention, server error with preserved input, upload failure, and success/navigation. Categorization pending/available/failed/accepted/dismissed states belong to Issue Detail, not this form. Supplied exports do not show tablet/mobile variants or the post-creation lifecycle.

## Open design decisions and blockers

- Exact breakpoints, navigation triggers, filter/table strategy, board mobile pattern, and form side-panel behavior require Stitch output and owner review.
- API contracts and permission details remain required before final interaction/state specs; no API behavior is inferred here.
- DSD-002..DSD-005 resolve AI scope, Issue Detail placement, permission, and update direction. Category taxonomy and detailed API/data contracts remain proposals. DPLAN-004..DPLAN-008 remain blocked until actual Stitch source and tablet/mobile exports are available.
- These briefs do not satisfy responsive export criteria. Keep DPLAN-004..DPLAN-008 blocked until source-linked tablet/mobile designs are available and accepted.
