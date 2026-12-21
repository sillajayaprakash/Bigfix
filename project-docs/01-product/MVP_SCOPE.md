# MVP Scope and Release Boundaries

## Must ship
- Authentication and sessions.
- Workspace and membership management.
- Invitations and roles.
- Projects.
- Issues with types, required controlled categories, statuses, priorities, severity, labels, reporter, assignee, due date, and environment details.
- Issue list, filtering, search, pagination, and Kanban board.
- Comments and append-only activity history.
- Real-time issue/comment/notification events.
- Private S3 attachments.
- Each issue has one required category, separate from issue type. DSD-006 approves `AUTHENTICATION`, `WORKSPACES_MEMBERSHIPS`, `PROJECTS`, `ISSUES_WORKFLOWS`, `COLLABORATION`, `ATTACHMENTS`, `DASHBOARD_ANALYTICS`, and `OTHER` (`OTHER` is the fallback). Manual and AI categorization share this enum. AI categorization remains an optional asynchronous MVP capability: persist the issue before enqueueing and show suggestions on Issue Detail. Users with issue-edit permission may accept or dismiss; dismissal permanently dismisses that specific suggestion. Explicit, user-triggered regeneration is an MVP Issue Detail action: PENDING/AVAILABLE blocks it; ACCEPTED/DISMISSED/FAILED permits it. Retries reuse a generation and explicit regeneration creates a new one. Archived issues are read-only for AI categorization. DSD-007 approves the historical backfill policy; detailed API/operational contracts remain subject to technical validation. In the strict-$0 demo deployment, paid AI execution is deferred until an owner-approved no-cost provider exists; manual category selection remains fully available, and unavailable AI must not create jobs or fake suggestions (DSD-018). See `../02-architecture/AI_CATEGORIZATION_FLOW.md`.
- Dashboard overview.
- Automated tests, staging/production deployment, logging, and monitoring.

## Not required for MVP
- Releases and release history.
- Duplicate detection and vector search.
- AI reproduction step generation.
- An in-form AI category suggestion before issue persistence.
- AI title generation, priority suggestion, and description improvement shown in the current Create Issue PNG are not documented MVP capabilities and are out of scope.
- GitHub/Bitbucket integrations.
- Advanced custom workflow builder.
- Billing, subscriptions, and enterprise SSO.
- Native mobile applications.

## Scope control
Any new feature must have:
1. Problem statement.
2. User value.
3. Data/API/security impact.
4. Estimate and dependencies.
5. Owner approval.
6. Updated PRD, roadmap, and decision log.
