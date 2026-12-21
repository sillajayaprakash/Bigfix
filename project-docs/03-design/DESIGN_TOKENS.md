# BugTrack Design Token Evidence

**Status:** Evidence catalog in progress; values are not owner-approved implementation tokens.  
**Evidence:** 34 local PNG exports in `../../stitch_layouts/` (named screen/state files and generic `screen*.png` exports).  
**Unavailable:** Stitch project/source, CSS, design variables, component library, and font metadata were not present in the project. The Markdown design guides are requirements, not source values.

## Evidence method and confidence

- **Measured in PNG:** Exact pixel RGB values repeated in the raster exports, and export pixel dimensions. These are image pixels; device scale factor and source CSS values are unknown.
- **Observed layout measurement:** Bounds/gutters read from the 1280 px desktop captures. They describe the export geometry, not guaranteed CSS tokens.
- **Estimate:** Visual approximation only; do not use as an implementation value without owner/Stitch confirmation.
- **Not evidenced:** No reliable value can be derived from the supplied artifacts.

Pixel color frequencies were sampled from representative Dashboard, All Issues, Issue Detail, Kanban, Create Issue, Inbox, Settings, and state exports. Large flat regions repeat across screens. Embedded avatars/illustrations and anti-aliased text introduce many additional colors; those are not treated as tokens.

## Color evidence

| Candidate semantic token | Observed pixel value | Evidence/status | Source evidence and notes |
|---|---|---|---|
| `canvas/outer` | `#0D0E14` | Measured; repeated flat region | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`, `bugtrack_create_issue_png.png`; common outer/sidebar background |
| `canvas/content` | `#121319` | Measured; repeated flat region | Same representative exports; common main canvas; some screens use other dark regions |
| `surface/card` | `#1B1B22` | Measured; repeated flat region | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`, `bugtrack_create_issue_png.png`; cards/table surfaces |
| `surface/raised` | `#1F1F26` | Measured; repeated flat region | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`, `bugtrack_issue_detail_png.png`; precise semantic use needs source confirmation |
| `border/default` | `#454652` | Measured; repeated | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`, `bugtrack_create_issue_png.png`; card/input/shell borders |
| `text/primary` | `#E4E1EB` | Measured; repeated | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`; foreground role inferred from placement |
| `text/secondary` | `#C6C5D5` | Measured; repeated | `bugtrack_all_issues_png.png`, `bugtrack_dashboard_png.png`; softer foreground role inferred from placement |
| `action/primary` | `#5E6AD2` | Measured; repeated | `bugtrack_all_issues_png.png`, `bugtrack_create_issue_png.png`, `bugtrack_dashboard_png.png`; primary action/chart accent |
| `status/success` | `#34D399` | Measured | `bugtrack_dashboard_png.png`, `bugtrack_create_issue_success_png.png`; green success/progress accent |
| `status/warning` | `#FBBF24` | Measured | `bugtrack_dashboard_png.png`, `bugtrack_all_issues_png.png`; amber issue/priority accent |
| `status/info` | `#60A5FA` | Measured; role inferred | `bugtrack_all_issues_png.png`, `bugtrack_issue_detail_png.png`; blue status/priority accent |
| `status/danger-surface` | `#93000A` | Measured | `bugtrack_all_issues_error_png.png`; error panel background; confirm semantic token/usage |
| `status/danger-text` | `#FFB4AB` | Measured | `bugtrack_create_issue_upload_failure_png.png`, error exports; foreground role inferred |

These are observed colors, not a complete token palette. The exports do not prove that every color is used consistently for the named semantic role. Warning, severity, priority, issue type, chart, avatar, and project colors need a source-level mapping before implementation.

### Contrast check (computed from observed raster colors)

Approximate WCAG relative-luminance ratios, computed from the listed hex values:

| Foreground / background | Ratio | Review |
|---|---:|---|
| `#E4E1EB` on `#121319` | 14.36:1 | Passes 4.5:1 normal-text threshold |
| `#C6C5D5` on `#121319` | 10.90:1 | Passes 4.5:1 normal-text threshold |
| `#34D399` on `#1B1B22` | 8.91:1 | Passes 4.5:1 normal-text threshold |
| `#FBBF24` on `#1B1B22` | 10.26:1 | Passes 4.5:1 normal-text threshold |
| `#60A5FA` on `#1B1B22` | 6.73:1 | Passes 4.5:1 normal-text threshold |
| `#FFB4AB` on `#93000A` | 5.51:1 | Passes 4.5:1 normal-text threshold |
| `#FDFAFF` on `#5E6AD2` | 4.54:1 | Passes 4.5:1 by a narrow margin; this pair was sampled in the Create Issue primary button. Verify across all primary button variants and rendered sizes |

Ratios cover only these exact sample pairs. They do not assess small icons, focus indicators, hover/disabled variants, overlays, or every foreground/background pairing.

### Button contrast coverage

| Button evidence | Measured pair | Result | Coverage |
|---|---|---:|---|
| Primary Create Issue button, default export | `#FDFAFF` on `#5E6AD2` | 4.54:1 | Measured in one static PNG; narrow pass for normal text |
| Secondary/outlined actions | Foreground/background are not fully separable for all instances from the current raster exports | Not verified across every variant | Requires source tokens or confirmed pixel samples per button/state |
| Disabled, hover, pressed, keyboard focus, destructive, and loading variants | No complete set of state exports/source definitions | Not verified | Static PNGs cannot establish interaction-state coverage |

The request to verify contrast across every button variant and interaction state cannot be completed from the available evidence. The 4.54:1 sample must not be generalized to all primary buttons or states.

## Typography evidence

| Property | Evidence | Status |
|---|---|---|
| Font family | No font file, CSS, Stitch source, or metadata in the repository | Not evidenced; do not infer a family from raster appearance |
| Font sizes/weights/line heights | Text is visibly tiered (page title, section title, body, metadata), but no source values exist | Visual estimates only; exact scale not approved |
| Character style | Compact sans-serif appearance in exports | Estimate only; owner/Stitch confirmation needed |

## Geometry and shape evidence

| Property | Observed evidence | Status |
|---|---|---|
| Desktop export sizes | Most state exports are 1280 × 1024; Dashboard 1280 × 1114; Issue Detail 976 × 1600; other file dimensions should be retained in the export index | Measured PNG dimensions; not breakpoints |
| Left navigation | At 1280 px exports, visible shell occupies about 240 px including divider | Observed layout measurement; CSS sizing/device scale unknown |
| Top bar | Header band is about 56 px high in representative desktop exports | Observed layout measurement; not a confirmed token |
| Main content gutter | Main content begins about 24 px after shell boundary in representative exports | Observed layout measurement; not a complete spacing scale |
| Primary buttons | Approximately 36 px tall in `bugtrack_all_issues_png.png` and `bugtrack_create_issue_png.png` | Visual estimate from raster bounds; actual CSS height/line-height unknown |
| Issue table rows | Approximately 41 px per row in `bugtrack_all_issues_png.png` | Visual estimate; row density may vary by screen/state |
| Form controls | Approximately 36 px tall for common select/input controls in `bugtrack_create_issue_png.png` | Visual estimate; date field/editor controls differ |
| Input/card radii | Rounded corners are visible, but exact radii are not reliably separable from raster anti-aliasing | Not evidenced as a numeric token |
| Spacing scale | Repeated visual rhythm exists; source scale cannot be recovered from screenshots | Not evidenced; do not turn apparent 8/16/24 px gaps into tokens without source confirmation |
| Shadows/elevation | Dark surfaces and borders define most separation; no consistent shadow token can be established | Not evidenced |
| Breakpoints | No responsive exports or source breakpoints | Not evidenced |
| Icon family/sizing | Icons are visible, but no icon asset/font/source is present | Not evidenced |
| Focus ring/motion | Static PNGs do not show focus or motion preference variants | Not evidenced |

## Cross-screen consistency findings

- The dark canvas/surface palette and primary purple/blue action color repeat across the named screen exports.
- Error and success colors are visible, but semantic roles are not fully mapped; issue priorities also use amber and blue.
- Screenshot samples include many colors from avatars, project labels, charts, and status badges. These are not necessarily global palette tokens.
- Most desktop exports use 1280 px width. The 976 × 1600 Issue Detail capture differs in aspect ratio but does not identify a breakpoint or prove a mobile layout.
- The All Issues export contains stray clipped glyphs/code-like text at the bottom edge. Treat this as an export artifact requiring source verification, not a UI component.
- The Create Issue export showed several AI actions. DSD-002..DSD-006 limit AI to optional post-persistence categorization shown on Issue Detail; remove/flag the Create Issue AI controls. Category is separate from issue type and uses the approved shared manual/AI enum. The source still needs an editable update and re-export.

## Owner confirmation needed

1. Confirm the observed colors that are intended to become semantic tokens, especially status/priority mappings and the primary button foreground/background pairing.
2. Supply/access the Stitch project or source values for font family, exact type scale, spacing, radii, elevations, breakpoints, icon system, focus ring, and motion.
3. Confirm whether the stray bottom-edge content in All Issues is an export defect.
4. Confirm design labels and required-field presentation for the approved category enum; values themselves are not evidenced in the current PNGs and remain product tokens/labels rather than visual tokens.

Until these are resolved, this is a traceable evidence catalog rather than a final implementation token contract.
