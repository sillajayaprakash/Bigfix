# Design System Specification

The final values must be extracted from approved Stitch designs before implementation. Do not invent a competing visual system in code.

Evidence-based references for the current PNGs are maintained in `DESIGN_TOKENS.md` and `REUSABLE_COMPONENT_SPEC.md`. These records separate observed values from estimates and unresolved items; they are not a final approved implementation contract.

## Tokens to capture
- Color: background, surface, elevated surface, text, muted text, border, primary, success, warning, danger, info.
- Typography: font family, display/title/body/label/caption sizes, weights, line heights.
- Spacing: base unit and scale.
- Radius: controls, cards, dialogs, pills.
- Shadows/elevation.
- Breakpoints (not present in supplied exports; pending owner/Stitch confirmation).
- Focus ring and motion preferences.
- Icon family and sizing.

## Component inventory
Button, icon button, input, textarea, select, checkbox, radio, badge, tooltip, dropdown, dialog, drawer, tabs, table, pagination, avatar, avatar group, toast, skeleton, empty state, error state, command/search, issue card, issue row, status badge, priority indicator, kanban column, activity item, comment composer.

## Rules
- Use semantic tokens, not scattered arbitrary hex values.
- Preserve accessible contrast and visible keyboard focus.
- Use consistent disabled/loading states.
- Respect reduced-motion preferences.
- Do not use color as the only way to communicate status or priority.
