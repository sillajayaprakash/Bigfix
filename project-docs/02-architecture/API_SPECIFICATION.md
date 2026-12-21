# REST API Contract

Base path: `/api/v1`. JSON request/response bodies unless specified. All protected endpoints require a valid session and server-side authorization.

## Standard success
```json
{
  "success": true,
  "message": "Issue created",
  "data": {}
}
```

## Standard error
```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": []
  }
}
```

## Status codes
`200` success, `201` created, `202` accepted for asynchronous processing, `204` successful no-content, `400` malformed request, `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict, `422` business-rule validation, `429` rate-limited, `500` unexpected server error.

## Authentication
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`
- `POST /auth/verify-email`

### Local Phase 1 authentication behavior

- `POST /auth/register` accepts `{ name, email, password }`. Email is trimmed and lowercased; passwords must be 12–128 characters. User, hashed 24-hour verification token, and encrypted verification-email outbox event are persisted in one MongoDB transaction. Duplicate addresses receive the same generic response as new registrations.
- `POST /auth/verify-email` accepts `{ token }`; the 43-character opaque token is one-time-use and expiry is checked in application code as well as by the TTL index.
- `POST /auth/login` accepts `{ email, password }`, requires an active verified account, and applies an IP-based rate limit. Successful authentication rotates any existing session and returns a CSRF token.
- `GET /auth/me` returns the current user and CSRF token. Authenticated activity slides the 30-minute idle expiry but never extends the seven-day absolute expiry.
- `POST /auth/logout` requires the exact configured `Origin`, a valid session cookie, and the matching `X-CSRF-Token`; it revokes the server-side session.
- The session cookie is `__Host-bugtrack.sid` with `HttpOnly`, `Secure`, `SameSite=Lax`, and `Path=/`; raw session tokens are never stored in MongoDB. Auth state-changing requests reject foreign or missing origins.
- If loopback SMTP is not configured, registration reports that delivery is unconfigured; the API does not claim that a message was sent. SMTP delivery failures are logged without message contents and recorded for bounded retry.

## Workspaces and membership

### Phase 3 local implementation

Implemented routes:
- `POST /workspaces` — creates a workspace and its creator's `ADMIN` membership in one transaction.
- `GET /workspaces` — paginated list derived from the caller's memberships.
- `GET /workspaces/:workspaceId` — requires membership.
- `PATCH /workspaces/:workspaceId` — requires `ADMIN`.

Membership management and invitation routes remain planned, not implemented in this scope:
- `GET /workspaces/:workspaceId/members`
- `POST /workspaces/:workspaceId/invitations`
- `POST /invitations/accept`
- `PATCH /workspaces/:workspaceId/members/:userId`
- `DELETE /workspaces/:workspaceId/members/:userId`

Workspace slugs are globally unique, lowercase letters/digits/hyphens, and 3–40 characters. A cryptographically random suffix is tried on collision. `ownerId` records the creator only; authorization is based solely on the caller's membership. Missing and non-member workspace requests both return `404`.

## Projects
- `POST /workspaces/:workspaceId/projects` — `ADMIN` or `PROJECT_MANAGER`.
- `GET /workspaces/:workspaceId/projects` — any workspace member; paginated.
- `GET /projects/:projectId` — any workspace member.
- `PATCH /projects/:projectId` — `ADMIN` or `PROJECT_MANAGER`.
- `POST /projects/:projectId/archive` — `ADMIN` or `PROJECT_MANAGER`.

Project keys are 2–10 uppercase letters/digits and must start with a letter; uniqueness is per workspace. `createdBy` records provenance only. All workspace members can read all projects in that workspace in this implementation; `DEVELOPER`, `QA`, and `VIEWER` cannot mutate projects. Non-members receive `404` for both missing and existing project IDs. Mutations require the configured Origin and CSRF token. Invitations are intentionally deferred, so only a workspace creator can normally obtain its initial membership in the current UI.

## Issues
- `POST /projects/:projectId/issues`
- `GET /projects/:projectId/issues`
- `GET /issues/:issueId`
- `PATCH /issues/:issueId`
- `POST /issues/:issueId/archive`
- `PATCH /issues/:issueId/status`
- `PATCH /issues/:issueId/assignee`
- `PATCH /issues/:issueId/priority`
- `GET /issues/:issueId/activity`
- `GET /issues/:issueId/comments`
- `POST /issues/:issueId/comments`

The existing issue/project routes specify archive operations, not hard deletion. No hard-delete endpoint, permission, or cascade behavior is approved. Proposed hard-delete lifecycle and effects on associated resources/backups are documented as pending approval in `RETENTION_AND_DELETION_PROPOSAL.md`.

Owner-approved DSD-006 makes `category` required on every issue and distinct from `type`. The enum is `AUTHENTICATION | WORKSPACES_MEMBERSHIPS | PROJECTS | ISSUES_WORKFLOWS | COLLABORATION | ATTACHMENTS | DASHBOARD_ANALYTICS | OTHER`. `POST /projects/:projectId/issues` must require `category` from this enum. On `PATCH /issues/:issueId`, omission means unchanged; null/empty is invalid and cannot clear category. A value change requires existing issue-edit permission, increments `categoryRevision`, and records activity. Values validate against the same server-owned enum as AI output. Imports are not an MVP API; if a future import is approved, every row must supply a valid category or an explicitly configured mapping, otherwise reject it for correction. Never silently assign `OTHER`.


## Attachments
- `POST /issues/:issueId/attachments/presign`
- `POST /issues/:issueId/attachments/confirm`
- `GET /attachments/:attachmentId/download-url`
- `DELETE /attachments/:attachmentId`

## Notifications and dashboard
- `GET /notifications`
- `PATCH /notifications/:notificationId/read`
- `PATCH /notifications/read-all`
- `GET /analytics/overview`
- `GET /analytics/issues-by-status`
- `GET /analytics/issues-by-priority`
- `GET /analytics/recent-activity`

## AI
- `POST /issues/:issueId/ai-categorization`
- `GET /issues/:issueId/ai-suggestions`

### DPLAN-021 API reliability contract — CONDITIONALLY APPROVED (DSD-010); technical validation open

Owner-approved direction: category is a separate required controlled field using the DSD-006 approved enum; acceptance/dismissal/regeneration require issue-edit permission; retries reuse a generation; explicit regeneration creates a new generation; dedicated accept/dismiss endpoints are used. DSD-009 approves the user-facing Issue Detail regeneration action and state eligibility. DSD-010 conditionally approves the endpoint structure, DTOs, error mappings, and idempotency mechanics below, subject to technical validation and consistency review.

**Provider disabled for the $0 demo (DSD-018):** manual category endpoints and issue create/edit remain fully usable. When no AI provider is enabled, the API must expose deployment-level categorization unavailability separately from a null/no-suggestion response, and Issue Detail shows the DSD-018 unavailable message. Create and manual category updates must not create AI jobs, outbox records, quota consumption, or PENDING suggestions. A direct regeneration request while disabled is rejected without durable side effects. The exact availability DTO and error mapping are open technical-contract details; do not infer that a paid provider exists or queue work that cannot complete.

| Operation | Proposed route/body | Permission / behavior |
|---|---|---|
| Read | `GET /issues/:issueId/ai-suggestions`; no body | Authenticated issue-read permission plus tenant/project access. Returns authoritative category/categoryRevision and the latest generation or null. |
| Accept | `POST /issues/:issueId/ai-suggestions/:suggestionId/accept`; empty JSON body | Issue-edit permission (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA`; `VIEWER` denied) and tenant/project access. Conditional atomic update of issue category/revision, suggestion state, and activity. |
| Dismiss | `POST /issues/:issueId/ai-suggestions/:suggestionId/dismiss`; empty JSON body | Same issue-edit permission. Permanently transitions that suggestion to DISMISSED; no issue category mutation. |
| Regenerate | Existing `POST /issues/:issueId/ai-categorization`; empty JSON body plus `Idempotency-Key` header | Issue-edit permission. PENDING/AVAILABLE block new generation; ACCEPTED/DISMISSED/FAILED permit one. Same key/fingerprint replays original successful response. Archived issues are read-only and reject the operation. |

All schemas below are proposed contracts, not approved endpoint contracts. Actor IDs and internal job/provider details are never returned.

**Read response (`GET /issues/:issueId/ai-suggestions`, 200):** Return persisted current issue category/revision and the latest generation, or `null` before a generation exists. Older generations remain stored under the approved retention policy but are not returned by this current-state endpoint.
```json
{"success":true,"data":{"issueId":"iss_123","category":"ISSUES_WORKFLOWS","categoryRevision":3,"currentSuggestion":{"suggestionId":"sug_456","generation":2,"suggestionRevision":2,"status":"AVAILABLE","suggestedCategory":"COLLABORATION","stale":false,"createdAt":"2026-12-20T10:00:00Z","availableAt":"2026-12-20T10:00:08Z"}}}
```
For no generation, `currentSuggestion` is `null`. FAILED includes safe `failureCode`; PENDING has no `suggestedCategory`; ACCEPTED/DISMISSED include their terminal timestamp. `stale` is derived from current `categoryRevision !== sourceCategoryRevision`.

**Accept (`POST .../:suggestionId/accept`, empty JSON body, 200):**
```json
{"success":true,"data":{"issue":{"issueId":"iss_123","category":"COLLABORATION","categoryRevision":4},"suggestion":{"suggestionId":"sug_456","generation":2,"suggestionRevision":3,"status":"ACCEPTED","suggestedCategory":"COLLABORATION","acceptedAt":"2026-12-20T10:01:00Z"}}}
```
**Dismiss (`POST .../:suggestionId/dismiss`, empty JSON body, 200):**
```json
{"success":true,"data":{"suggestion":{"suggestionId":"sug_456","generation":2,"suggestionRevision":3,"status":"DISMISSED","suggestedCategory":"COLLABORATION","dismissedAt":"2026-12-20T10:01:00Z"}}}
```
**Regenerate (`POST /issues/:issueId/ai-categorization`, empty JSON body, `Idempotency-Key` header, 202):**
```json
{"success":true,"data":{"issueId":"iss_123","suggestionId":"sug_789","generation":3,"suggestionRevision":1,"status":"PENDING"}}
```

**Conditionally approved error mapping (DSD-010; technical validation open):**

| HTTP | Code | Meaning / use |
|---|---|---|
| 400 | `MALFORMED_REQUEST` | Malformed JSON, invalid path/header syntax, missing required idempotency header. |
| 401 | `UNAUTHENTICATED` | Missing/invalid session. |
| 403 | `FORBIDDEN` | Authenticated user lacks issue-read or issue-edit permission. |
| 404 | `RESOURCE_NOT_FOUND` | Issue/suggestion missing, deleted, deleting, or outside caller's visible tenant scope. Same response prevents existence leakage. |
| 409 | `SUGGESTION_NOT_AVAILABLE` | Suggestion is pending/failed or not eligible for action. |
| 409 | `SUGGESTION_ALREADY_ACCEPTED` / `SUGGESTION_ALREADY_DISMISSED` | Opposite terminal action attempted. Repeating the same action instead returns 200 with current persisted state and creates no duplicate side effect. |
| 409 | `SUGGESTION_STALE` | Suggestion is stale or no longer the current actionable generation. |
| 409 | `CATEGORY_REVISION_CONFLICT` | Current category revision differs from the suggestion source revision; no category write occurs. |
| 409 | `ACTIVE_GENERATION_EXISTS` | A different regeneration request conflicts with an existing PENDING/AVAILABLE generation. |
| 409 | `IDEMPOTENCY_KEY_REUSED` | Same scoped unexpired key is presented with a different request fingerprint. |
| 409 | `ISSUE_ARCHIVED` | Archived issues are read-only for AI categorization; accept, dismiss, and regenerate are rejected. |
| 422 | `CATEGORY_INVALID` / `INVALID_SUGGESTION_STATE` | Stored or submitted value violates the approved enum/lifecycle invariant. |
| 429 | `REGENERATION_RATE_LIMITED` | Proposed regeneration quota exceeded; include `Retry-After` where determinable. |
| 503 | `TEMPORARY_SERVICE_UNAVAILABLE` | Durable write/enqueue intent cannot be committed, or mutation cannot safely complete due to temporary dependency failure. No partial state is reported as success. |
| 500 | `INTERNAL_ERROR` | Unexpected failure; no provider details or stack traces exposed. |

Worker/provider failure after durable acceptance is an asynchronous `FAILED` suggestion state (safe `failureCode`), not an HTTP 503 on the original successful `202`. GET may still return persisted state if the worker is unavailable. No client actor/workspace/role/category value for accept is trusted.

DSD-010 conditionally approved the idempotency direction; DSD-011 conditionally approved the concrete algorithm below. Regeneration uses a high-entropy opaque key, keyed hash only, request fingerprint and original successful response. Scope is workspace, actor, endpoint, and issue. Identical concurrent requests resolve to one operation; different fingerprints under an unexpired key return `409 IDEMPOTENCY_KEY_REUSED`. Retention remains the DSD-008-approved 24 hours from the first server-side successful-response decision. Database feasibility, operational key-rotation margin, and implementation validation remain open. Accept/dismiss use state idempotency rather than this key mechanism.

### Idempotency technical validation proposal — CONDITIONALLY APPROVED (DSD-011); validation open

The owner conditionally approved this algorithm in DSD-011. The 24-hour retention remains the DSD-008 decision. Database feasibility and implementation remain unapproved; this proposal does not claim exactly-once queue delivery.

#### Key generation and hash storage

- The client generates a cryptographically random 256-bit key per logical regeneration attempt and reuses that key only when retrying that attempt. Encode as unpadded base64url (43 characters). Reject missing, malformed, or overlong keys before database work; proposed maximum is 128 ASCII characters.
- Server calculates `HMAC-SHA-256(K_idem[v], UTF8(key))` with a dedicated key from the managed secret store. Store exactly the 32-byte digest as `keyHash` plus `keyHashVersion`; never persist the raw key. Keep the key outside general application config and rotate it independently from session/signing secrets.
- A 256-bit random key has ample collision resistance for this use. HMAC prevents offline checking of guessed keys against a database dump. The approved regeneration rate limits further constrain online guessing. Treat duplicate digest with a different fingerprint as a conflict, never as a replay.
- Rotation: all active instances use one write-key version at a time. Stage a new version as read-capable while the old version remains the sole writer, then switch the fleet only after old writers are drained. During overlap, lookup computes digests under every retained version. Retain previous secrets until all records created under them have expired plus an owner-approved operational margin. The margin value remains to be set. Persist `keyHashVersion`; do not allow mixed-version writers to create distinct rows for the same raw key.
- Redact `Idempotency-Key` at ingress and in reverse-proxy, app, tracing, analytics, error-reporting, and support logs. Never echo it in response headers/body or exception text. Logging only a non-reversible request correlation ID is allowed.

#### Canonical request fingerprint

Proposed fingerprint: `SHA-256(UTF8("bugtrack-idempotency:v1\0") || canonicalRequestBytes)`, stored as 32 bytes. Use a versioned, length-delimited representation so fields cannot concatenate ambiguously:

1. API semantic version (`v1`).
2. Uppercase HTTP method (`POST`).
3. Normalized route template (`/issues/{issueId}/ai-categorization`) and canonical issue ID.
4. Normalized media type (`application/json`; charset normalized if present).
5. Canonical JSON request body. The current regeneration body is empty; if future fields are added, reject duplicate JSON object keys and canonicalize JSON using RFC 8785/JCS before hashing. Do not normalize Unicode strings beyond the API's explicitly documented validation because normalization could change field semantics.
6. Any future query parameter only if it changes operation semantics; otherwise reject unsupported query parameters. Version the fingerprint format before changing these rules.

Exclude the idempotency key itself, cookies/session tokens, authorization headers, trace/request IDs, User-Agent, Accept/encoding, connection headers, and other transport metadata. Include workspace and actor in the canonical tuple as well as the approved record scope, alongside endpoint and resource. JSON whitespace, object-key order, and equivalent accepted serialization must not change the fingerprint. Use type-tagged, length-prefixed components (or canonical JSON over a fixed object) to prevent delimiter ambiguity. A same key with a different resulting fingerprint is `409 IDEMPOTENCY_KEY_REUSED`.

#### Expiration and replay boundary

- Define `firstSuccessfulResponseAt` as the persisted server-side successful-response decision instant for the first `202`: a database-generated UTC timestamp captured in the transaction that commits the generation/outbox/idempotency snapshot, immediately before commit. The API sends no successful response before that transaction commits. Actual network delivery cannot be known, so this timestamp is the auditable boundary rather than a claim that the client received bytes. Store `expiresAt = firstSuccessfulResponseAt + 24 hours`; the key is valid only while `now < expiresAt`. At `now >= expiresAt`, it is expired. A committed operation whose response bytes are lost still has this start time; a same-key retry recovers the original response without extending retention.
- If the process crashes after DB commit but before sending bytes, the key remains valid and retry returns the stored `202`. Do not restart the 24-hour clock on replay.
- Expiry is logical and does not depend on MongoDB TTL deletion timing. A delayed TTL cleanup is acceptable. If an expired record remains, the request path atomically replaces/removes it under the unique key after confirming expiry; it must not replay an expired response or fail indefinitely on the stale unique row. Retain TTL cleanup as storage cleanup only.
- Proposed but not yet expressly owner-approved: allow reuse after logical expiry as a new request, subject to current archive, active-generation, permission, and rate-limit checks. This does not guarantee a new generation: PENDING/AVAILABLE still yields `409 ACTIVE_GENERATION_EXISTS`. Confirm this key-reuse behavior during technical closure.
- If an otherwise successful `202` is produced but delivery to the client fails, the client retries with the same key and gets the original response while within the 24-hour window. A new key is not the recovery mechanism for uncertain delivery.

#### Response snapshot

Persist the original successful HTTP status (`202`), content type, and JSON response body snapshot containing only stable fields such as `issueId`, `suggestionId`, `generation`, and initial `status: PENDING`. Exclude trace IDs, timing diagnostics, transient rate-limit headers, and secrets. Replay the original response snapshot even if the suggestion has since advanced to AVAILABLE/FAILED/ACCEPTED/DISMISSED; clients then refetch persisted state. Recheck current authentication and workspace/resource access before replay. If the issue is archived, reject replay with `409 ISSUE_ARCHIVED` as approved by DSD-011; do not return saved `202` and do not create work.

#### Concrete proposed request lifecycle

1. Authenticate and authorize the actor; resolve workspace/project/issue server-side and reject archived issue. Validate and normalize key, request, and fingerprint. These current resource checks precede any replay.
2. Look up an unexpired idempotency row in the approved scope. If found, compare fingerprint: equal returns stored status/body; different returns 409. Do this before quota accounting so a replay is not counted again.
3. For an expired row, replace/remove it under a transaction/conditional write and unique index. Then recheck request operation eligibility.
4. In one MongoDB transaction, recheck that the issue is not archived, conditionally confirm no PENDING/AVAILABLE generation exists, apply quota accounting once, allocate the next generation, insert PENDING `ai_suggestions`, insert the idempotency record with response snapshot and expiry anchor, and insert one outbox intent. The transaction either commits all logical operation records or none; if archive won the race, abort and return `409 ISSUE_ARCHIVED`.
5. Return the stored `202` response only after commit. The outbox dispatcher publishes at least once and records dispatch progress; it may publish duplicates after a crash. The worker deduplicates by suggestion ID + generation and conditionally processes the persisted PENDING row. This aims for exactly one logical regeneration record, not exactly-once delivery or execution.

#### Failure and recovery matrix

| Failure/race | Persisted result | Retry/recovery behavior |
|---|---|---|
| Validation/auth fails before transaction | No operation/idempotency row | Return 4xx; correct request or authorization and retry as applicable. |
| DB fails before commit | Transaction aborts; no logical regeneration | Return temporary failure if commit is known not to have occurred; retry same key. |
| Commit outcome is unknown to API | Either all operation rows exist or none | Client retries same key; lookup resolves whether the operation committed. |
| API crashes after commit, before response delivery | Suggestion + idempotency snapshot + outbox exist | Same-key retry replays original 202; no second generation. |
| Identical concurrent requests on same/different instances | Unique scoped idempotency index permits one winner | Loser reloads winner and replays body/status; no second operation. |
| Same unexpired key, different fingerprint | Winning fingerprint remains authoritative | Return 409 `IDEMPOTENCY_KEY_REUSED`; do not mutate or enqueue. |
| Outbox publish fails after 202 | Durable PENDING suggestion and outbox remain | Dispatcher retries/reconciles; same logical operation is retained. |
| Dispatcher publishes then crashes before marking dispatched | Queue may receive duplicate delivery | Worker uses suggestion ID/generation and conditional PENDING transition; duplicates are harmless no-ops after state advances. Delivery is at least once. |
| Expired record remains due to TTL lag | Expired row may still occupy unique index | Request path conditionally replaces/removes expired row; treat request as new subject to active-generation/rate rules. |
| Worker/provider fails | Same generation remains and follows documented retry/failure lifecycle | No new generation from retry; user regeneration is separate and state-gated. |

Required constraints: unique scoped idempotency key digest; unique `(issueId, generation)`; partial unique active suggestion per issue for PENDING/AVAILABLE; unique outbox dedupe identity per suggestion generation and event type. The idempotency row, generation allocation, suggestion, and outbox intent must share a transaction or an equivalently proven atomic protocol. No design claim here establishes exact-once job delivery.

**MongoDB feasibility status:** MongoDB platform documentation supports multi-document transactions on multi-node replica sets and sharded clusters; standalone is insufficient. No Atlas deployment tier/configuration or Mongoose version is confirmed in project sources. Candidate transaction concerns are primary + snapshot + majority. Driver retry labels and session-propagation rules, sharded unique-index constraints, transaction limits, and index operational costs are detailed in `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md`. DSD-011's target atomicity and unique/TTL direction remain conditional until deployment/database validation; no feasibility test or index build was performed.

Issue creation requires `category` from the DSD-006 enum. Issue update omission preserves category; null/empty is invalid. Imports are not an MVP API. Any future approved import must include a valid category or explicit user-configured mapping; unmapped rows are rejected for correction and never silently assigned `OTHER`.

Issue creation, not a separate client call, creates the first generation after successful issue persistence. The categorization POST is the explicit user-triggered regeneration action approved by DSD-009. DSD-010 conditionally approves one regeneration per issue per 10 minutes and five per actor per workspace per hour, enforced server-side across devices and sessions with no ordinary-user exemption. Provider-budget constraints, quota storage, and operational feasibility remain subject to technical review. Full lifecycle detail: `AI_CATEGORIZATION_FLOW.md`.

## Contract requirements
For every endpoint document:
- Authentication requirement.
- Required role/permission.
- Path/query/body schema.
- Response DTO.
- Error cases.
- Pagination/sort behavior.
- Side effects (activity, notifications, jobs, socket events).
- Idempotency/retry behavior.
- Tests.

Do not accept `actorId`, `role`, `workspaceId`, or ownership fields as authoritative from client input. Derive identity from session and validate resource scope.
