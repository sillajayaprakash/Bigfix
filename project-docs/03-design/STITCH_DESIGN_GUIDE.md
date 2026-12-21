# Stitch Design Guide

## Purpose
Use Google Stitch (or the selected Stitch product) to create visual concepts and screen designs. Stitch output is a design reference, not an implementation specification or a source of production data.

## Design sequence
1. Create a consistent app shell and design direction.
2. Design authentication screens.
3. Design workspace and project selection.
4. Design dashboard.
5. Design issue list and filters.
6. Design issue creation/editing.
7. Design issue detail and activity/comments.
8. Design Kanban board.
9. Design notifications and settings.
10. Design responsive variants and interaction states.

## Required design handoff per screen
- Screen name and route.
- Primary user and permission assumptions.
- Desktop, tablet, and mobile layouts.
- Component inventory.
- Design tokens used.
- Clickable controls and expected actions.
- Form fields and validation messages.
- Loading, empty, error, success, disabled, and permission-denied states.
- Modal/drawer behavior.
- Keyboard and accessibility behavior.
- Data dependencies and API endpoints (from API specification).
- Screenshot/export and Stitch project reference.

## Visual guidance
Aim for a focused, modern developer SaaS interface inspired by the clarity of Linear and the information density of Jira, without copying proprietary branding. Use a consistent spacing scale, typography hierarchy, semantic colors, accessible contrast, and predictable navigation.

Do not design controls that have no defined product behavior. Do not infer backend behavior from a visual mockup.
