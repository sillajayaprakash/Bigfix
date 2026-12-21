# Definition of Done

A feature is DONE only when all applicable items pass.

## Product
- [ ] Approved scope and acceptance criteria met.
- [ ] User can complete the intended workflow.

## UI
- [ ] Controls work; no dead buttons or fake navigation.
- [ ] Real API integration where persistence is required.
- [ ] Loading, empty, success, validation, error, and disabled states.
- [ ] Responsive behavior matches approved design.
- [ ] Keyboard and accessible labels/focus behavior.

## Backend/data
- [ ] Request validation.
- [ ] Business rules enforced server-side.
- [ ] Workspace/project authorization enforced.
- [ ] Data persists and reloads correctly.
- [ ] Indexes and transaction behavior considered.
- [ ] Consistent API errors and DTOs.

## Integrations
- [ ] Real-time event is authorized and published after persistence.
- [ ] Background jobs are retry-safe and observable.
- [ ] External service failure does not create false success.

## Quality
- [ ] Unit tests pass.
- [ ] API/integration tests pass.
- [ ] Relevant E2E tests pass.
- [ ] Typecheck and lint pass.
- [ ] No known critical issue introduced.

## Process
- [ ] Documentation updated.
- [ ] Task tracker updated.
- [ ] Known issues and next steps updated.
- [ ] Actual test results reported.
- [ ] Owner review completed where required.
