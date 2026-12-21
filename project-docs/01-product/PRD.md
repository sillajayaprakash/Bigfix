# Product Requirements Document

## 1. Goals
Deliver a reliable MVP for team-based bug and issue tracking with secure collaboration and a focused AI assist.

## 2. Personas
- Admin: owns workspace configuration and membership.
- Project manager: organizes projects, triages issues, and assigns work.
- Developer: works on assigned issues and communicates progress.
- QA: reports defects, validates fixes, and reopens issues when needed.
- Viewer: can inspect permitted project information without modifying it.

## 3. Core user journeys
1. Register → verify email → create workspace.
2. Invite teammate → teammate accepts invitation → membership is established.
3. Create project → configure project key → access project.
4. Create issue → validate fields → persist issue → receive issue key.
5. Assign issue → notify assignee → update activity.
6. Move issue through workflow → record activity → broadcast update.
7. Comment and attach screenshot → persist content and metadata → notify relevant users.
8. Review dashboard → view server-derived statistics.

## 4. Functional requirements
- Authentication: register, login, logout, current user, password reset, email verification.
- Workspace: create, list, view, update, invite, accept invitation, manage memberships.
- Project: create, list, view, update, archive.
- Issue: create with a required category, read, update with category remaining required, archive/soft-delete, assign, change priority, change status, filter, search, paginate.
- Collaboration: comments, mentions where supported, activity timeline, notifications.
- Attachments: presigned upload, upload confirmation, authorized download, deletion.
- Category: every issue has one required value from the DSD-006 enum: `AUTHENTICATION`, `WORKSPACES_MEMBERSHIPS`, `PROJECTS`, `ISSUES_WORKFLOWS`, `COLLABORATION`, `ATTACHMENTS`, `DASHBOARD_ANALYTICS`, or `OTHER`. Category is separate from issue type. Manual and AI categorization use the same list; `OTHER` is the fallback. DSD-007 approves the historical backfill policy; execution and audit mechanism remain subject to technical review in `../02-architecture/AI_CATEGORIZATION_FLOW.md`.
- AI: AI categorization remains an MVP capability. When an approved provider is enabled, after an issue is validated and persisted, categorize it asynchronously and make a validated suggestion available on Issue Detail. Users with issue-edit permission may explicitly accept or dismiss; dismissal permanently dismisses that specific suggestion. Do not auto-apply AI output. Explicit, user-triggered regeneration is an MVP Issue Detail action requiring issue-edit permission. PENDING/AVAILABLE block regeneration; ACCEPTED/DISMISSED/FAILED permit a new generation. Worker retries reuse the same generation; regeneration creates a new generation. Archived issues are read-only for AI categorization. Create Issue does not present a pre-persistence AI suggestion. Under the $0 demo deployment, paid OpenAI execution is deferred; no AI jobs or pending suggestions are created while no provider is enabled. Issue Detail explains AI is unavailable and manual category selection/editing works fully (DSD-018). API and operational details remain subject to technical validation.
- Dashboard: aggregate real persisted issue data.

## 5. Non-functional requirements
- Enforce tenant isolation on every workspace-owned resource.
- Keep secrets server-side.
- Validate all inputs.
- Use pagination for collection endpoints.
- Support keyboard access and responsive layouts.
- Provide observable logs and health checks.
- Avoid blocking issue creation on AI or notification delivery.

## 6. Out of scope
See `MVP_SCOPE.md`. Do not add out-of-scope capabilities without an approved change.

## 7. Product analytics
Do not add third-party tracking by default. Operational metrics and product analytics require an explicit privacy-conscious decision.
