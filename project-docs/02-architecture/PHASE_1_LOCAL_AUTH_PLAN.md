# Phase 1 Plan — Local Setup and Register/Login/Logout

**Status:** Documentation plan only. Implementation is not authorized.

## Objective

Build and run BugTrack locally at $0, covering registration, login, logout, and the email-verification step required by the documented registration flow. Use only non-sensitive demo data. No cloud resource, hosted deployment, paid service, or external mail provider is part of this phase.

## Scope

- Local pnpm monorepo setup for the approved Next.js/Express/TypeScript architecture.
- Local MongoDB Community development instance; use only after selecting a dev server version/configuration compatible with the Atlas Free managed-version candidate. Do not connect to or create an Atlas cluster.
- Registration, password hashing with Argon2id, login, logout, opaque server-managed sessions with hashed tokens, secure cookie/CSRF behavior, and required auth rate limits.
- Local Mailpit capture for verification messages. Registration verification links must expire and be rejected after expiry. The API-process worker may poll the MongoDB outbox under DSD-020's conditional design baseline.
- Local-only auth persistence and the indexes needed for users, sessions, and verification tokens, subject to documentation/schema approval before implementation.

## Explicitly outside this phase

Password reset, workspace/project creation, invitations, issue workflows, attachments, AI execution, hosted email, backend hosting, Atlas cluster creation, production availability, and any paid or time-limited service. AI categorization remains in the MVP; deferring it here does not remove the feature.

## Suggested sequence

1. Before implementation, recheck security advisories, current patched Node 24 and MongoDB driver versions, Mongoose/driver compatibility, and the latest Atlas Free server version as required by DSD-017. Escalate any required version outside approved ranges to the owner.
2. Confirm the local MongoDB Community version and setup (standalone vs replica set) against the chosen session/outbox/index requirements. Record any schema/index change as a proposal before implementation.
3. Establish local environment configuration and a local Mailpit inbox. Keep secrets local and out of version control; use demo-only identities/data.
4. Implement the auth contracts and persistence, preserving required email verification. Queue verification delivery through the MongoDB outbox; the worker can share the API process, and checks token expiry before send and when the link is used.
5. Verify register → captured verification message → verify → login → logout, session revocation, invalid/expired credentials, rate limits, CSRF and cookie behavior, and workspace isolation prerequisites. Run only local tests once explicitly authorized.

## Real blockers before the affected work

1. **Explicit Phase 1 implementation authorization.** Current permission allows documentation and research only; no setup/code/dependency/test work may start without it.
2. **Local MongoDB server/configuration choice before database-backed auth work.** DSD-016 approves Atlas Free only as a conditional design baseline; it does not approve MongoDB Server/FCV or a local Community setup. Select the local server version and standalone/replica-set topology against session/outbox/index needs before implementing persistence. Monorepo scaffolding can be done after authorization while this decision is pending.
3. **Session expiry policy before session implementation.** `KNOWN_ISSUES.md` leaves session duration open. Select idle/absolute lifetime and cookie lifetime before implementing session creation and expiry. Other authorized setup tasks need not wait for this decision.

No remote email provider blocks this strictly local phase: Mailpit can capture messages locally. A hosted version is different. If Render Free remains a candidate, its official docs say outbound SMTP ports 25, 465 and 587 are blocked; an email provider HTTPS API on port 443 is the viable path. Resend currently advertises a free tier of 3,000 emails/month and 100/day, but sending to arbitrary users requires a verified sender domain; `onboarding@resend.dev` is limited to the account owner's address. No provider or domain is approved, and domain ownership is unknown.

## Exact authorization message

> I authorize Phase 1 implementation only: local setup and Register/Login/Logout, including the documented registration email-verification flow using a local Mailpit inbox; local MongoDB Community setup; necessary local schema/index and application changes; dependency manifests/lockfile and dependency installation; and local Phase 1 tests. Use non-sensitive demo data, Node.js 24 at its latest supported security patch, and follow the mandatory DSD-017 pre-implementation security/compatibility recheck. You may do authorized setup/scaffolding first, but before database-backed authentication implementation, present the proposed local MongoDB Community version/topology and session idle/absolute lifetime/cookie policy for my approval. Do not create or connect to Atlas, use paid services, deploy, or implement password reset, workspaces, projects, invitations, issues, attachments, AI execution, or other phases. Preserve all existing decisions and security requirements, report exact changes, and keep DPLAN-021 IN_PROGRESS.

Sending this exact message would authorize only the stated local Phase 1 work; the two auth-specific choices remain required gates before database-backed authentication implementation. Until then, this file remains a plan.
