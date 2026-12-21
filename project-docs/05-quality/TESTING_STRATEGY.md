# Testing Strategy

## Unit tests — Vitest
Test pure utilities, validators, permission policies, workflow transitions, and service logic with dependencies mocked where appropriate.

## API tests — Vitest + Supertest
Test status codes, schemas, response DTOs, authentication, authorization, error mapping, and side effects.

## Integration tests
Use an isolated test database and Redis. Verify Mongoose indexes/constraints, transactions where used, queue behavior, and repository queries.

## E2E — Playwright
Test complete user journeys:
1. Register/login/logout.
2. Create workspace and project.
3. Invite and accept membership.
4. Create issue and verify issue key.
5. Assign issue and change status.
6. Comment and see activity.
7. Upload and access attachment.
8. Receive authorized real-time update.
9. See real dashboard aggregates.

## Security tests
- Cross-workspace IDOR attempts.
- Role escalation attempts.
- Session expiry and revocation.
- CSRF and CORS behavior.
- Rate limiting.
- Unsafe upload and file access.
- Socket room authorization.
- Sensitive information leakage.

## Test data
Use factories and seeded fixtures only in test/development environments. Never present fixtures as production records.

## Quality gate
CI should run format check, lint, typecheck, unit tests, API/integration tests, and build. Run E2E against a controlled test environment.
