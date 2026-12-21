# Project Overview

## Product
BugTrack is a collaborative bug and issue tracking platform inspired by Jira and Linear.

## Problem
Development teams need a reliable place to report defects, assign work, prioritize issues, discuss fixes, attach evidence, and understand project progress.

## Primary users
- Workspace administrators
- Project managers
- Developers
- QA/testers
- Read-only stakeholders

## Product principles
1. Functional over decorative: every shipped control performs its stated action.
2. Clear ownership: every issue has a reporter and may have an assignee.
3. Traceability: important changes are recorded in activity history.
4. Secure collaboration: workspace data is isolated and access is role-controlled.
5. Fast workflows: issue creation, triage, filtering, and status changes should be straightforward.
6. AI assists; humans decide: AI suggestions never silently override user choices.

## MVP capabilities
- Email/password registration and login.
- Secure server-managed sessions.
- Workspace creation and membership.
- Invitations and role-based access.
- Project creation and management.
- Bug/task/feature issue creation and management.
- Priorities, severity, statuses, assignees, labels, filters, and search.
- Kanban board.
- Comments and issue activity history.
- Real-time updates and notifications.
- Screenshot/file attachments through private S3.
- AI bug categorization as an asynchronous suggestion.
- Dashboard summary and issue statistics.

## Explicitly deferred
- Release/version management.
- AI duplicate detection.
- AI reproduction-step generation.
- GitHub integration.
- Advanced custom workflows.
- Advanced analytics and reporting.
- Billing and subscription management.

## Success definition
A team can register, create a workspace, invite members, create a project, report an issue, assign it, discuss it, attach evidence, move it through a workflow, and see authorized collaborators receive updates—without relying on hardcoded demo data.
