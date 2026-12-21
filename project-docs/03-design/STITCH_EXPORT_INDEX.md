# Stitch Export Index

**Status:** Local file inventory complete; original filenames retained.  
**Stitch project/source:** Not present in this repository; owner/source access required to add external references and validate generic-file mappings.  
**Mapping confidence:** Named filenames are explicit. `screen*.png` mapping is visual identification only and should be validated against Stitch before implementation.

| Original PNG | Dimensions | Screen/state mapping | Confidence / notes |
|---|---:|---|---|
| `bugtrack_all_issues_empty_png.png` | 1280 × 1024 | All Issues — empty | Filename explicit |
| `bugtrack_all_issues_error_png.png` | 1280 × 1024 | All Issues — error | Filename explicit |
| `bugtrack_all_issues_loading_png.png` | 1280 × 1024 | All Issues — loading | Filename explicit |
| `bugtrack_all_issues_png.png` | 1280 × 1048 | All Issues — loaded | Filename explicit; bottom edge contains stray clipped/code-like glyphs |
| `bugtrack_create_issue_png.png` | 1280 × 1024 | Create Issue — default | Filename explicit; source shows obsolete AI controls and does not evidence the required DSD-006 manual category field. Update/re-export when editable Stitch source is available. |
| `bugtrack_create_issue_server_error_png.png` | 1280 × 1024 | Create Issue — server error | Filename explicit |
| `bugtrack_create_issue_submitting_png.png` | 1280 × 1024 | Create Issue — submitting | Filename explicit |
| `bugtrack_create_issue_success_png.png` | 1280 × 1024 | Create Issue — success | Filename explicit |
| `bugtrack_create_issue_upload_failure_png.png` | 1280 × 1024 | Create Issue — upload failure | Filename explicit |
| `bugtrack_create_issue_validation_error_png.png` | 1280 × 1024 | Create Issue — validation error | Filename explicit |
| `bugtrack_dashboard_png.png` | 1280 × 1114 | Dashboard — loaded | Filename explicit |
| `bugtrack_inbox_png.png` | 1280 × 1024 | Inbox — loaded | Filename explicit |
| `bugtrack_issue_detail_empty_png.png` | 1280 × 1024 | Issue Detail — empty | Filename explicit; intended empty condition unclear |
| `bugtrack_issue_detail_error_png.png` | 1280 × 1024 | Issue Detail — error | Filename explicit |
| `bugtrack_issue_detail_loading_png.png` | 1280 × 1024 | Issue Detail — loading | Filename explicit |
| `bugtrack_issue_detail_png.png` | 976 × 1600 | Issue Detail — loaded | Filename explicit; tall aspect ratio does not prove responsive/mobile variant |
| `bugtrack_kanban_board_empty_png.png` | 1280 × 1024 | Kanban — empty | Filename explicit |
| `bugtrack_kanban_board_error_png.png` | 1280 × 1024 | Kanban — error | Filename explicit |
| `bugtrack_kanban_board_loading_png.png` | 1280 × 1024 | Kanban — loading | Filename explicit |
| `bugtrack_kanban_board_png (1).png` | 1280 × 1024 | Kanban — loaded | Filename explicit; unusual suffix retained |
| `bugtrack_my_issues_png.png` | 1280 × 1024 | My Issues — loaded | Filename explicit |
| `screen (1).png` | 1280 × 1024 | Inbox — error | Visual mapping; validate in Stitch |
| `screen (11).png` | 1280 × 1024 | My Issues — loading | Visual mapping; validate in Stitch |
| `screen (13).png` | 1280 × 1024 | My Issues — no matching filter results | Visually inspected; validate canonical state name/source |
| `screen (14).png` | 1280 × 1024 | Settings — profile/default | Visual mapping; validate in Stitch |
| `screen (15).png` | 1280 × 1024 | Settings — profile save success | Visually inspected; validate canonical state/source |
| `screen (16).png` | 1280 × 1024 | Settings — saving/pending | Visually inspected; validate canonical state/source |
| `screen (17).png` | 1280 × 1024 | Settings — error | Visual mapping; validate in Stitch |
| `screen (18).png` | 1280 × 1024 | Settings — validation error | Visual mapping; validate in Stitch |
| `screen (3).png` | 1280 × 1024 | Inbox — loading | Visual mapping; validate in Stitch |
| `screen (5).png` | 1280 × 1024 | Inbox — empty | Visual mapping; validate in Stitch |
| `screen (7).png` | 1280 × 1024 | My Issues — no assigned issues | Visually inspected; validate canonical state/source |
| `screen (9).png` | 1280 × 1024 | My Issues — error | Visual mapping; validate in Stitch |
| `screen.png` | 1280 × 1024 | Inbox — empty/no notifications | Visual mapping; validate canonical state/source |

## Responsive export status

There are no tablet or mobile PNGs in the supplied 34-file folder. No files are indexed as responsive variants for Dashboard, All Issues, Issue Detail, Kanban, or Create Issue. Add each actual Stitch export here only after it is created and reviewed; record viewport dimensions, screen, state, source reference, and mapping confidence. Do not repurpose the 976 × 1600 Issue Detail export as mobile evidence without source confirmation.

## Source references

- Local source of evidence: `stitch_layouts/<original filename>`.
- External Stitch project URL, screen IDs, component IDs, and version history: unavailable in supplied project files; owner must provide/access these.
- Do not rename or overwrite original exports until the owner/source confirms canonical names. Add canonical aliases here when confirmed.
