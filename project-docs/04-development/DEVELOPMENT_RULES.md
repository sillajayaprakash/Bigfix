# Development Rules

- Work in small, reviewable tasks.
- One task should have one clear outcome.
- Read current status and task dependencies before editing.
- Do not implement unrelated features in the same task.
- Do not bypass validation, authorization, or tests to make a demo work.
- Use feature branches and meaningful commits.
- Do not commit `.env`, credentials, user data, or production dumps.
- Do not suppress TypeScript errors with broad `any`, `@ts-ignore`, or unsafe casts without a documented reason.
- Handle loading, empty, success, and error states.
- Keep API DTOs stable and documented.
- Use server-side authorization for every protected mutation and read.
- Add database indexes intentionally.
- Use structured logging; never log passwords, tokens, secrets, or sensitive issue contents unnecessarily.
- Run formatting, lint, typecheck, unit/integration tests, and relevant E2E tests before completion.
- Update docs when behavior or contracts change.
