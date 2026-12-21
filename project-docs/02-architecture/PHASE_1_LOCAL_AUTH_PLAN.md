# Phase 1 Plan — Local Setup and Register/Login/Logout

**Status:** Local Phase 1 authentication implementation is complete. MongoDB/session choices are approved in DSD-021; Mailpit v1.35.1 is installed user-locally from the official release, configured for loopback-only SMTP/UI, and the captured-email browser flow plus expired/reused-link checks are verified.

## Objective

Build and run BugTrack locally at $0, covering registration, login, logout, and the email-verification step required by the documented registration flow. Use only non-sensitive demo data. No cloud resource, hosted deployment, paid service, or external mail provider is part of this phase.

## Scope

- Local pnpm monorepo setup for the approved Next.js/Express/TypeScript architecture.
- Local MongoDB Community 9.0.9, isolated single-node replica set bound to `127.0.0.1:27018` with a BugTrack-specific data directory. Preserve the existing standalone service/data on `127.0.0.1:27017`; do not connect to or create an Atlas cluster.
- Registration, password hashing with Argon2id, login, logout, opaque server-managed sessions with hashed tokens, secure cookie/CSRF behavior, and required auth rate limits.
- Local Mailpit capture for verification messages when installed. Registration verification links must expire and be rejected after expiry. The API-process worker may poll the MongoDB outbox under DSD-020's conditional design baseline.
- Session policy: 30 minutes idle, 7 days absolute; sliding cookie lifetime never extends beyond the absolute expiry. Use `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, server-side expiry enforcement, session rotation on authentication, logout revocation, and CSRF defenses.
- Local-only auth persistence and the indexes needed for users, sessions, verification tokens, and outbox delivery.

## Explicitly outside this phase

Password reset, workspace/project creation, invitations, issue workflows, attachments, AI execution, hosted email, backend hosting, Atlas cluster creation, production availability, and any paid or time-limited service. AI categorization remains in the MVP; deferring it here does not remove the feature.

## Suggested sequence

1. DSD-017 security/compatibility recheck completed before implementation. Pin and verify the exact MongoDB driver resolution in the manifest and lockfile.
2. **Complete:** Start and verify the isolated local MongoDB 9.0.9 single-node replica set; keep the existing standalone service/data untouched.
3. **Complete:** Configure local SMTP for Mailpit on loopback and add guarded local lifecycle commands. Keep secrets local and out of version control; use demo-only identities/data.
4. **API complete:** Implement the auth contracts and persistence, preserving required email verification. Queue verification delivery through the MongoDB outbox; the API-process worker checks token expiry before send and when the link is used.
5. **Complete:** API tests verify register → verification → login → logout, session revocation, expiry, rate limits, CSRF and cookie behavior. Browser E2E verified captured email, link verification, login/logout, and rejection of expired and reused links.

## Local database setup

The approved local replica set is configured and verified. From the repository root, use:

```powershell
corepack pnpm db:start
corepack pnpm db:status
corepack pnpm db:stop
```

The connection string for local development is `mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0`. The project-specific service uses `%LOCALAPPDATA%\BugTrack\MongoDB\9.0.9-rs0`; the existing standalone MongoDB service/data on `127.0.0.1:27017` remains separate and unchanged. Do not connect to Atlas.

## Implementation status

- The owner has authorized local Phase 1 implementation and approved the local MongoDB/session choices in DSD-021. The isolated local replica set, authentication API, and local browser UI are implemented.
- Mailpit v1.35.1 was approved and installed in the user-local BugTrack tools directory from its official GitHub release after SHA-256 verification. The API is configured for loopback SMTP and the captured-email browser E2E, including expired and reused links, has passed.
- Local MongoDB transactions, authentication indexes, token expiry, sessions, CSRF, and outbox behavior pass integration tests. This does not authorize or validate Atlas.

No remote email provider blocks this strictly local phase: Mailpit can capture messages locally. A hosted version is different. If Render Free remains a candidate, its official docs say outbound SMTP ports 25, 465 and 587 are blocked; an email provider HTTPS API on port 443 is the viable path. Resend currently advertises a free tier of 3,000 emails/month and 100/day, but sending to arbitrary users requires a verified sender domain; `onboarding@resend.dev` is limited to the account owner's address. No provider or domain is approved, and domain ownership is unknown.

## Authorization record

The quoted text is the authorization wording captured at the start of Phase 1. DSD-021 records the owner's later approval of the MongoDB and session choices.

> I authorize Phase 1 implementation only: local setup and Register/Login/Logout, including the documented registration email-verification flow using a local Mailpit inbox; local MongoDB Community setup; necessary local schema/index and application changes; dependency manifests/lockfile and dependency installation; and local Phase 1 tests. Use non-sensitive demo data, Node.js 24 at its latest supported security patch, and follow the mandatory DSD-017 pre-implementation security/compatibility recheck. You may do authorized setup/scaffolding first, but before database-backed authentication implementation, present the proposed local MongoDB Community version/topology and session idle/absolute lifetime/cookie policy for my approval. Do not create or connect to Atlas, use paid services, deploy, or implement password reset, workspaces, projects, invitations, issues, attachments, AI execution, or other phases. Preserve all existing decisions and security requirements, report exact changes, and keep DPLAN-021 IN_PROGRESS.

The owner confirmed this local Phase 1 scope. The two auth-specific choices are now recorded in DSD-021; implementation remains limited to the boundary above.
