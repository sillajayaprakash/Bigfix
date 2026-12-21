# CI/CD Plan

## Pull request checks
1. Install using frozen lockfile.
2. Formatting check.
3. Lint.
4. Typecheck.
5. Unit tests.
6. API/integration tests.
7. Frontend/backend build.
8. Dependency/security checks.
9. E2E tests in controlled environment where configured.

## Deployment
- Merge to main triggers staging deployment.
- Staging smoke tests and owner approval gate production.
- Production deploy uses immutable image/artifact.
- Keep previous deploy available for rollback.
- Do not run destructive database changes automatically without reviewed migration and rollback plan.

## Secrets
Use repository/environment secrets or cloud identity federation. Do not expose deployment credentials to untrusted pull-request workflows.
