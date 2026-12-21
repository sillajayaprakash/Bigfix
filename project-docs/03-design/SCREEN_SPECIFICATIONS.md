# Screen Specifications

Every screen must document purpose, route, access policy, data dependencies, interactions, and all UI states.

## Dashboard
Purpose: show workspace/project overview using live server data.
Data: issue totals, status distribution, priority distribution, recent activity.
States: loading skeleton, no projects, no issues, partial data failure, loaded.
No fake chart data in production.

## Project overview
Purpose: show project metadata and summary.
Interactions: navigate to issue list/board, edit/archive subject to permissions.
States: loading, not found, forbidden, archived.

## Issue list
Purpose: find and triage issues.
Interactions: search, filters, sort, pagination, create issue, open detail.
Requirements: URL should preserve useful filter state where appropriate; server is source of truth.
States: loading, empty project, no filter matches, API error.

## Kanban board
Purpose: visualize issues by workflow status.
Interactions: open issue, move issue with drag-and-drop, keyboard-accessible status change.
Requirements: optimistic update only with rollback on failure; server validates transition and permission.
States: loading, empty columns, move pending, move failed.

## Issue detail
Purpose: inspect and modify a single issue.
Interactions: edit fields, assign, change status, comment, attach file, view activity, and where an approved provider is enabled, view/accept/dismiss/regenerate the asynchronous category suggestion.
Requirements: every mutation calls API; activity reflects persisted changes. Category is always manually selectable/editable without an AI provider. Under DSD-018's $0 demo deployment, Issue Detail shows “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” It does not show fake/sample suggestions or unavailable AI actions; no AI job is left pending.
States: loading, not found, forbidden, stale data, mutation pending/error, persisted AI suggestion lifecycle when enabled, and deployment-level AI unavailable state.

## Forms and dialogs
Every form must have field-level validation, submit pending state, server error mapping, success behavior, and protection against duplicate submission.
