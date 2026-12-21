# Security Requirements

## Identity and sessions
- Hash passwords with Argon2id.
- Generate cryptographically random opaque session tokens.
- Store only token hashes.
- Use HttpOnly, Secure, appropriately SameSite cookies.
- Rotate/revoke sessions on sensitive events.
- Rate-limit login, registration, reset, invitation, and AI endpoints.
- Use CSRF defenses for cookie-authenticated state-changing requests.

## Authorization and tenant isolation
- Deny by default.
- Enforce workspace membership and role on every protected endpoint.
- Verify resource relationships (workspace → project → issue).
- Never rely on frontend route guards as security.
- Apply same authorization to Socket.io rooms and S3 download URL issuance.
- Add IDOR and cross-tenant tests.

## API and application
- Validate inputs and output DTOs.
- Use secure headers and explicit CORS allowlists.
- Avoid leaking stack traces or internal details.
- Protect against injection, mass assignment, and unsafe query construction.
- Keep dependencies patched.
- Use request size limits and rate limits.

## Files
- Private S3 bucket; block public access.
- Short-lived presigned URLs.
- Verify object size and file signature.
- Restrict MIME types and extensions.
- Consider malware scanning/quarantine before download.
- Generate object keys server-side.

## AI and privacy
- Keep API keys server-side.
- Send only necessary issue content.
- Treat issue text as untrusted prompt input.
- Validate structured output.
- Apply workspace/user quotas and rate limits.
- Do not let AI perform privileged actions automatically.

### AI categorization API reliability (DSD-009/010; conditional technical validation)
- Authorize every suggestion read/action against the authenticated user's issue and workspace/project access; apply the existing issue-edit permission to accept, dismiss, and proposed regeneration. Use scoped not-found responses for deleted, deleting, or inaccessible resources.
- Treat the persisted issue category and `categoryRevision` as authoritative. Accept uses an atomic revision check; worker output never mutates category. First valid accept/dismiss terminal transition wins; retries cannot reopen terminal suggestions or duplicate activity.
- For regeneration idempotency, accept bounded high-entropy opaque keys; persist a keyed digest rather than raw key, redact it from logs, and bind it to authenticated workspace/user, endpoint, issue, and request fingerprint. Same-key concurrent calls resolve to one durable generation/outbox intent and replay the original successful response. A different fingerprint conflicts while the key is unexpired. DSD-010 conditionally approves these mechanics; implementation details require validation.
- Enforce the conditionally approved limits (one per issue per 10 minutes; five per actor/workspace per hour) server-side across devices and sessions, with no ordinary-user exemption. Validate quota storage, race safety, provider-budget constraints, and operational feasibility.
- Archived issues are read-only for AI categorization; accept, dismiss, and regenerate are rejected server-side.
- Do not expose raw provider errors, prompts, stack traces, or unrelated tenant data in DTOs, logs, or realtime invalidation events. A post-202 worker failure is safe persisted state; only failure to commit durable intent returns a temporary API error.
- Threat review must cover IDOR, key replay, key leakage, cross-tenant idempotency collisions, concurrent terminal actions, category revision races, quota bypass, and duplicate enqueue side effects.

### Idempotency key and fingerprint (DSD-011 conditional approval; validation open)
- Generate a fresh 256-bit cryptographically random key per logical attempt; client reuses it only for retries. Use 43-character unpadded base64url with a bounded input length.
- Hash with HMAC-SHA-256 under a dedicated managed-secret version. Store the binary digest and version only. Keep old key versions available for lookup for at least the lifetime of records created with them; rotate in staged read-old/write-old then read-old+new/write-new phases and drain old writers before switching.
- Fingerprint only semantic request inputs using a versioned, unambiguous canonical byte representation. Proposed JSON canonicalization is RFC 8785/JCS with duplicate-key rejection. Exclude credentials, idempotency key, trace IDs, User-Agent, and transport headers. Reject unknown semantic query inputs or include them explicitly in the versioned representation.
- Ensure raw keys are scrubbed before logs/traces/analytics/error reporting, including proxies. Do not echo the key or fingerprint input in errors. Store a one-way fingerprint digest only.
- Recheck authorization/resource scope before replaying stored response. Archived issues reject regeneration and replay. No replay may create work or bypass current access control.
- Unique-index/transaction design must be reviewed for cross-tenant isolation, secret rotation races, stale TTL rows, digest collision handling, rate-limit races, and duplicate outbox delivery. DSD-011 conditionally approves the direction; database feasibility and implementation remain unapproved. The previous-secret operational retention margin still needs a defined value.
- MongoDB transaction security/durability proposal: run with least-privilege database roles that permit required CRUD only; use transaction-level primary/snapshot/majority options if validated for the chosen Atlas topology. Every Mongoose operation must use the same session, and transaction callbacks must have no non-database side effects because drivers can retry them. Review cross-tenant scoping and shard-key-prefix requirements for every unique constraint. Technical findings and unverified deployment assumptions are in `../02-architecture/MONGODB_TRANSACTION_INDEX_FEASIBILITY.md`.

## Operations
- Store secrets in a secret manager.
- Redact secrets from logs.
- Enable backups and test restore.
- Audit privileged actions.
- Define retention/deletion behavior before production.
- Conditional DSD-008 retention decisions and pending proposals for audit history, hard deletes and backups are tracked in `../02-architecture/RETENTION_AND_DELETION_PROPOSAL.md`; unresolved privacy/security conditions require approval before production.
- Restores must be tested for tenant isolation and must not resurrect deleted records or jobs; proposed tombstone replay and backup expiry controls are specified in the retention/deletion proposal.
