# Coding Standards

## General
- TypeScript strict mode.
- Prefer explicit types for public APIs and domain boundaries.
- Avoid duplicated business rules.
- Use descriptive names and small cohesive modules.
- Keep side effects at clear service/repository boundaries.

## Frontend
- Feature-based organization.
- TanStack Query for server state.
- React Hook Form + Zod for forms.
- Zustand only for cross-screen client UI state.
- Accessible semantic HTML and keyboard behavior.
- Avoid giant components; extract reusable components when behavior is shared.

## Backend
- Route → middleware → controller → service → repository/model.
- Controllers handle HTTP translation, not business policy.
- Services enforce workflow and permission-aware business rules.
- Repositories encapsulate persistence queries.
- Validate all external input.
- Return DTOs, not raw Mongoose documents.
- Centralize error handling and response shape.

## Naming
- Components/types: PascalCase.
- Functions/variables: camelCase.
- Constants: UPPER_SNAKE_CASE where appropriate.
- Files: follow consistent kebab-case or module convention; do not mix arbitrarily.

## Errors
Use typed/domain errors and a centralized error handler. Do not expose stack traces or internal database details to clients.
