# AGENTS.md — Mandatory instructions for AI coding agents

## 1. Mission and source of truth
Build BugTrack according to the approved specifications. This is a real, persistent, multi-user bug and issue tracking product—not a static prototype.

Read `README.md`, this file, `project-docs/01-product/PROJECT_OVERVIEW.md`, `PRD.md`, `MVP_SCOPE.md`, and the relevant architecture/design/quality documents before starting a task.

Precedence when documents conflict:
1. Explicit, latest owner decision recorded in `DECISION_LOG.md`.
2. Product and architecture specifications.
3. Feature-specific task acceptance criteria.
4. Existing implementation, only if it does not contradict approved requirements.

If a conflict cannot be resolved, stop and ask. Do not invent a decision.

## 2. No implementation before approval
The project is currently in the documentation and planning stage. Do not scaffold the app, install dependencies, generate application code, or deploy anything until the owner explicitly says to begin implementation.

## 3. Non-negotiable engineering rules
- Use TypeScript across frontend, backend, and shared packages.
- Preserve the separate Next.js frontend and Express backend in one pnpm monorepo.
- Keep the backend a modular monolith; do not introduce microservices without approval.
- MongoDB is the source of truth for durable business data.
- Redis is for cache, queues, and cross-instance coordination—not the only storage for business records.
- Use server-managed opaque sessions. Never store bearer session tokens in localStorage.
- Enforce workspace and project authorization on the server for every protected resource.
- Use private S3 buckets and short-lived presigned URLs.
- Keep OpenAI keys and all secrets on the server.
- Validate untrusted input at API boundaries with shared Zod schemas where practical.
- Keep controllers thin; business rules belong in services.
- Do not expose Mongoose documents directly as public API contracts.
- Use consistent API error and pagination formats.
- Persist important activity before broadcasting real-time events.
- Make background jobs retry-safe and idempotent.
- Add indexes based on documented query patterns.
- Do not silently change schemas, API contracts, roles, status transitions, or architecture.

## 4. Anti-static / anti-placeholder rules
A feature is not complete because it looks correct in the browser.

Never:
- Add buttons that do nothing.
- Use `alert()` as a substitute for a real workflow.
- Leave forms that only update local component state when persistence is required.
- Hardcode sample records as if they were live user data.
- Display fake analytics, fake notifications, fake search results, or fake activity.
- Add dead navigation links or decorative controls that imply functionality.
- Swallow errors or show success before the server confirms success.
- mark a feature complete while its API, persistence, permissions, or tests are missing.

Allowed only when explicitly requested:
- Clearly labeled design prototypes.
- Isolated fixtures and seeded test data.
- Storybook/component examples.
- Temporary mocks behind an explicit development-only adapter, never silently used in production.

Every visible control must have a defined behavior. If it is not in the current scope, remove it or visibly label it as unavailable/planned; do not pretend it works.

## 5. Required feature workflow
For every feature:
1. Read its requirement and task.
2. Identify UI, API, data model, authorization, events, and tests affected.
3. Confirm dependencies and contract compatibility.
4. Implement backend behavior and persistence.
5. Implement frontend behavior against the real API.
6. Add loading, empty, success, validation, and failure states.
7. Add authorization and tenant-isolation tests.
8. Add unit/integration/E2E tests appropriate to risk.
9. Run relevant checks and report actual results.
10. Update task status, project status, known issues, and changelog where applicable.

Do not claim tests passed unless they were actually run. Report skipped tests and environmental blockers.

## 6. Definition of done
A task can be marked `DONE` only when:
- Acceptance criteria are met.
- UI is connected to real backend behavior where applicable.
- Data persists and reloads correctly.
- Authorization is enforced server-side.
- Loading, empty, success, and error states exist.
- Relevant automated tests pass.
- No console errors or broken navigation remain in the touched flow.
- Documentation and trackers are updated.
- Owner review is complete when the task requires visual/product approval.

## 7. Stitch design handoff
Stitch is the visual design source, not the business-logic source.
- Preserve approved visual hierarchy, layout, spacing, typography, colors, and responsive behavior.
- Translate designs into reusable components and design tokens.
- Do not copy generated static mock data as production behavior.
- Document interactions and state variants for each screen.
- If a design conflicts with accessibility, security, or a product requirement, raise the conflict instead of silently choosing.

## 8. Safe change management
Before broad refactors or schema/API changes:
- Explain the reason and impact.
- Identify migration and compatibility implications.
- Update the relevant docs and decision log.
- Obtain owner approval for architectural changes.

Never delete user data or run destructive migrations without explicit approval and a backup/rollback plan.

## 9. Continuity protocol — every work session
At the start:
- Read `PROJECT_STATUS.md`, `NEXT_STEPS.md`, `TASK_TRACKER.md`, and `KNOWN_ISSUES.md`.
- Inspect the actual repository state; do not assume the previous agent's summary is correct.
- Identify the single next task and its acceptance criteria.

At the end:
- Update the task tracker and project status.
- Record files changed, commands/tests run, results, blockers, and next exact task in `NEXT_STEPS.md`.
- Record new decisions in `DECISION_LOG.md`.
- Do not mark unverified work complete.

## 10. Required final report for each task
Report:
- Task ID and outcome.
- What changed (files/modules).
- User-visible behavior delivered.
- API/database/event changes.
- Tests and commands actually run, with pass/fail.
- Known limitations or blockers.
- Documentation/tracker updates.
- Recommended next task.

Be concise, factual, and transparent. Never fabricate completion.
