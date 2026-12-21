# Implementation Roadmap

Do not begin until the owner explicitly approves.

Current authorization: Phase 3 workspace and project functionality only. This does not authorize the invitation lifecycle or any other roadmap item or phase.

## Phase 0 — Design and specification readiness
- [ ] Approve PRD and MVP boundary.
- [ ] Complete database fields/indexes and integrity rules.
- [ ] Complete endpoint request/response/permission contracts.
- [ ] Complete Stitch screen handoff.
- [ ] Approve design tokens and interaction states.
- [ ] Break work into task IDs and dependencies.

## Phase 1 — Repository foundation
- [ ] Create pnpm monorepo.
- [ ] Configure TypeScript, lint, formatting, and test scripts.
- [ ] Create Next.js app and Express app.
- [ ] Add shared packages.
- [ ] Add Docker local dependencies.
- [ ] Add health checks and environment validation.

## Phase 2 — Authentication
- [ ] Registration, login, logout, current-user endpoint.
- [ ] Opaque session creation/validation/revocation.
- [ ] Email verification and password reset.
- [ ] CSRF/CORS/cookie configuration.
- [ ] Auth E2E tests.

## Phase 3 — Workspace and projects
- [x] Workspace creation and listing.
- [x] Membership and roles.
- [ ] Invitation lifecycle.
- [x] Project create/list/read/update/archive (no hard delete).
- [x] Authorization and workspace-isolation tests.

## Phase 4 — Issues
- [ ] Atomic issue-key allocation.
- [ ] Issue CRUD/archive.
- [ ] Workflow transition policy.
- [ ] Assignment, priority, severity, labels.
- [ ] Search/filter/pagination.
- [ ] Activity history.
- [ ] API and integration tests.

## Phase 5 — Core UI
- [ ] App shell and navigation.
- [ ] Dashboard.
- [ ] Project screens.
- [ ] Issue list and forms.
- [ ] Issue detail.
- [ ] Kanban with server-backed drag-and-drop.
- [ ] Responsive and accessibility checks.

## Phase 6 — Collaboration
- [ ] Comments and mentions policy.
- [ ] Notifications.
- [ ] Socket authentication and authorized rooms.
- [ ] Event publication after persistence.
- [ ] Reconnect/refetch behavior.
- [ ] Isolation and E2E tests.

## Phase 7 — Attachments
- [ ] Private S3 bucket and CORS.
- [ ] Presign, upload, confirm, download, delete.
- [ ] File validation and access checks.
- [ ] Failure and cleanup tests.

## Phase 8 — AI categorization
- [ ] BullMQ worker and retry policy.
- [ ] OpenAI integration.
- [ ] Strict structured output validation.
- [ ] Suggestion persistence and UI.
- [ ] AI failure isolation and rate limiting.

## Phase 9 — Dashboard and quality
- [ ] Real aggregation endpoints.
- [ ] Performance and security review.
- [ ] Full E2E suite.
- [ ] Accessibility and responsive review.

## Phase 10 — Release
- [ ] Staging deployment.
- [ ] Production secrets and domains.
- [ ] Monitoring and alerting.
- [ ] Backup/restore verification.
- [ ] Production smoke tests.
- [ ] Owner acceptance.
