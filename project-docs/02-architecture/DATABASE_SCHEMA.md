# Database Schema Specification

MongoDB Atlas with Mongoose. Use ObjectId references for independently queried/high-churn entities. Include `createdAt` and `updatedAt` where applicable. Workspace-owned documents must include `workspaceId`.

## Core collections
1. `users`
2. `sessions`
3. `workspaces`
4. `memberships`
5. `invitations`
6. `projects`
7. `issues`
8. `comments`
9. `attachments`
10. `notifications`
11. `activities`
12. `labels`
13. `ai_suggestions` *(proposed; not approved)*
14. `outbox_events` *(local verification-email dispatch is implemented for Phase 1; other uses remain conditional)*
15. `api_idempotency_records` *(DSD-010/011 conditional contract; database feasibility and implementation unapproved)*
16. `verification_tokens` *(hashed, one-time email-verification tokens)*

## Key fields

### users
`_id`, `name`, normalized unique `email`, `passwordHash`, `avatarUrl?`, `isEmailVerified`, `isActive`, timestamps.

### sessions
`_id`, `userId`, unique `tokenHash`, `csrfToken`, `expiresAt`, `absoluteExpiresAt`, `lastUsedAt`, `createdAt`. TTL indexes on both expiry dates; validate expiry in application logic too. The raw session token is never stored.

### verification_tokens
`_id`, `userId`, unique `tokenHash`, `expiresAt`, `createdAt`. The raw token is stored only as AES-256-GCM encrypted payload in the local email outbox, and is removed from the outbox after delivery.

### Local Phase 1 outbox behavior
The local API writes verification email events atomically with user and token creation. The encrypted token payload is retained only while delivery is pending; the worker checks token expiry before sending, uses a 60-second lease, retries SMTP delivery at most five times, and records terminal failure. Mailpit v1.35.1 is installed user-locally and the API is configured to use its loopback SMTP listener. If Mailpit is stopped, delivery is not confirmed and the outbox retries SMTP delivery.

### workspaces
`_id`, `name`, globally unique `slug`, `ownerId` (creator/provenance only), `description?`, timestamps. Local Phase 3 slug values are lowercase letters/digits/hyphens and 3–40 characters; collision retries use a safe random suffix. Workspace creation and the creator's `ADMIN` membership are committed in one transaction.

### memberships
`_id`, `workspaceId`, `userId`, `role` (`ADMIN | PROJECT_MANAGER | DEVELOPER | QA | VIEWER`), `joinedAt`. Unique compound index `(workspaceId, userId)`; local lookup index `(userId, joinedAt desc)`. This is the sole source of workspace/project authorization. Invitation and membership-management collections/routes are not implemented in Phase 3.

### invitations
`_id`, `workspaceId`, normalized `email`, `role`, `tokenHash`, `invitedBy`, `expiresAt`, `acceptedAt?`, timestamps. Do not store raw invitation tokens.

### projects
`_id`, `workspaceId`, `name`, `key`, `normalizedKey`, `description?`, `createdBy` (creator/provenance only), `status` (`ACTIVE | ARCHIVED`), timestamps. Key must match `^[A-Z][A-Z0-9]{1,9}$`; unique `(workspaceId, normalizedKey)`. Local project indexes also support workspace-scoped updated-time listing. Archive replaces hard deletion in this scope.

### issues
`_id`, `workspaceId`, `projectId`, `issueKey`, `title`, `description`, `type` (`BUG | TASK | FEATURE`), `category` (required DSD-006 enum, separate from type), `categoryRevision` (nonnegative integer, increments only on category change), `status` (`OPEN | IN_PROGRESS | IN_REVIEW | DONE`, default `OPEN`; DSD-022), `priority` (`LOW | MEDIUM | HIGH | CRITICAL`), `severity` (`TRIVIAL | MINOR | MAJOR | CRITICAL | BLOCKER`), `reporterId`, `assigneeId?`, `labelIds[]`, `version` (integer, starts at 1, increments on update/archive), `reproductionSteps[]?`, `expectedResult?`, `actualResult?`, `environment?`, `dueDate?`, `archivedAt?`, timestamps. Unique `(projectId, issueKey)` and indexes for project/status/priority/assignee/createdAt. Enum values are listed below and approved; schema/migration implementation is not authorized.

### comments
`_id`, `workspaceId`, `issueId`, `authorId`, `content`, `mentionedUserIds[]?`, `editedAt?`, `deletedAt?`, timestamps.

### attachments
`_id`, `workspaceId`, `projectId`, `issueId`, `uploadedBy`, `fileName`, `mimeType`, `fileSize`, `s3Key`, `scanStatus`, timestamps. Unique `s3Key`.

### notifications
`_id`, `workspaceId`, `userId`, `issueId?`, `type`, `title`, `message`, `readAt?`, timestamps. Index `(userId, readAt, createdAt)`.

### activities
`_id`, `workspaceId`, `projectId`, `issueId`, `actorId`, `action`, `field?`, `oldValue?`, `newValue?`, `metadata?`, `createdAt`. Append-only application policy; index `(issueId, createdAt)`.

### labels
`_id`, `workspaceId`, `projectId?`, `name`, `normalizedName`, `color`, timestamps. Unique scope-aware index.

## Issue numbering
Use a dedicated project counter or counter document updated atomically. Do not generate issue keys by reading the latest issue and incrementing in application memory. Define transaction/atomicity behavior and test concurrent creation.

## Indexing
Create indexes from actual access patterns. Minimum candidates:
- users: unique normalized email.
- sessions: unique tokenHash and TTL expiresAt.
- memberships: unique workspaceId + userId; userId + workspaceId lookup.
- projects: unique workspaceId + normalized key.
- issues: unique projectId + issueKey; workspaceId + projectId + createdAt; projectId + status + priority; projectId + assigneeId + status.
- comments: issueId + createdAt.
- activities: issueId + createdAt.
- notifications: userId + readAt + createdAt.
- attachments: issueId + createdAt.

## Data integrity rules
- Every query for a tenant-owned resource must include authorization scope.
- Verify that project belongs to workspace and issue belongs to project/workspace.
- Validate assignee membership and project eligibility.
- Use transactions where multi-document consistency is required and supported by the Atlas deployment.
- Define soft-delete/archive behavior and retention before implementation.
- Never trust client-provided actor IDs or role values.

## AI categorization proposed schema (DPLAN-021)

Owner has approved category as required and separate from issue type. Approved values are `AUTHENTICATION`, `WORKSPACES_MEMBERSHIPS`, `PROJECTS`, `ISSUES_WORKFLOWS`, `COLLABORATION`, `ATTACHMENTS`, `DASHBOARD_ANALYTICS`, and `OTHER`.

**Proposed `ai_suggestions` structure:**

| Field | Type/constraint |
|---|---|
| `_id` | ObjectId, stable suggestion ID |
| `workspaceId`, `projectId`, `issueId` | ObjectId refs, required; must match issue/project/workspace |
| `generation` | Positive integer, allocated atomically per issue |
| `suggestionRevision` | Monotonic integer incremented on every persisted lifecycle transition; used by invalidation events |
| `status` | `PENDING | AVAILABLE | FAILED | ACCEPTED | DISMISSED` |
| `suggestedCategory` | Approved enum; required for AVAILABLE/ACCEPTED/DISMISSED, absent for PENDING/FAILED |
| `sourceCategoryRevision` | Required integer snapshot for stale-acceptance check |
| `sourceIssueUpdatedAt` | Required diagnostic snapshot |
| `attemptCount`, `lastAttemptAt` | Retry metadata, updated in same generation |
| `failureCode`, `failedAt` | Sanitized terminal failure code/time; no raw provider output |
| `availableAt` | Set on successful validated result |
| `acceptedBy`, `acceptedAt` | Set only for ACCEPTED |
| `dismissedBy`, `dismissedAt` | Set only for DISMISSED; dismissal is permanent |
| `createdAt`, `updatedAt` | Required lifecycle timestamps |

**Proposed indexes:** unique `(issueId, generation)`; `(workspaceId, issueId, createdAt)` for issue history; partial unique `(workspaceId, issueId)` for statuses `PENDING` or `AVAILABLE`; `(status, updatedAt)` for operations. Generation allocation must be atomic. Exact index syntax must match the supported MongoDB deployment.

**Proposed lifecycle invariants:** retries update the same generation; duplicate jobs cannot create a second active suggestion; worker only transitions matching PENDING generation; accepted/dismissed are terminal; category values validate against one shared enum; every query is tenant-scoped.

**Retention/deletion status (DSD-008):** owner conditionally approved suggestion, outbox, idempotency and ordinary issue-linked retention periods. Hard-delete cascades and audit tombstone behavior remain proposals; backup periods are provisional; restore/S3 conditions remain open. See `RETENTION_AND_DELETION_PROPOSAL.md`. DSD-006/DSD-007 are unchanged.

**Transactional consistency proposal:** issue create + initial activity + generation-1 PENDING suggestion + outbox record commit together; outbox dispatch occurs after commit. Accept atomically condition-checks AVAILABLE and source category revision, updates category/revision, transitions suggestion, and appends activity. Dismiss atomically transitions AVAILABLE to DISMISSED with actor/time. Regeneration atomically checks no active generation, allocates next generation, and creates PENDING + outbox. If transactions are unavailable, an equivalent conditional-write and recovery design must be approved before implementation.

**Proposed `outbox_events` fields:** `_id`, `workspaceId`, `aggregateType`, `aggregateId`, `eventType`, identifier-only `payload`, `status` (`PENDING | DISPATCHED | FAILED | ABANDONED | CANCELLED`), `attemptCount`, `nextAttemptAt?`, `dispatchedAt?`, `resolvedAt?`, `resolutionReason?`, timestamps. Unique deduplication key for the associated suggestion generation/event is required but its exact representation remains to be approved. Dispatcher must retry idempotently and retain enough state to recover after Redis or publisher outage. Retention/cleanup and whether outbox shares a collection with other event types require architecture approval.

**Conditionally approved `api_idempotency_records` contract (DSD-010/011; database feasibility validation open):**

| Field | Proposed representation |
|---|---|
| `_id` | ObjectId. |
| `workspaceId`, `actorId`, `resourceId` | Required authoritative ObjectId scope values; `resourceId` is the issue ID. |
| `endpointKey`, `method` | Stable endpoint identifier and normalized method, e.g. `issue.ai-categorization.regenerate`, `POST`. |
| `keyHashVersion` | Secret version identifier for rotation lookup. |
| `keyHash` | 32-byte BSON binary HMAC-SHA-256 digest; raw key is never stored. |
| `fingerprintVersion` | Canonicalization protocol version. |
| `requestFingerprint` | 32-byte BSON binary SHA-256 digest of the versioned canonical request. |
| `responseStatus`, `responseContentType`, `responseBody` | Original successful status and stable response snapshot; no request/trace metadata. `responseBody` may be stored as canonical UTF-8 JSON bytes or a BSON document with stable serialization; choose one before implementation. |
| `operationType`, `suggestionId`, `generation` | Stable reference to the logical regeneration operation. |
| `firstSuccessfulResponseAt`, `expiresAt` | UTC instants; first timestamp is a database-generated response-decision timestamp captured in the transaction before commit; `expiresAt = firstSuccessfulResponseAt + 24h`. Boundary is expired at `now >= expiresAt`. Client receipt cannot be observed. |
| `createdAt` | Audit timestamp of row creation. |

**Recommended indexes/constraints:** unique `(workspaceId, actorId, endpointKey, resourceId, keyHashVersion, keyHash)`; query index on the same scope/key fields for lookup; TTL cleanup index on `expiresAt` (cleanup only, never the authorization for expiry); unique `(workspaceId, issueId, generation)` on `ai_suggestions` if `workspaceId` is the shard key (otherwise unique `(issueId, generation)` may suffice); partial unique active suggestion per issue where status is PENDING/AVAILABLE; unique outbox dedupe identity `(workspaceId, aggregateId/suggestionId, generation, eventType)` if workspace sharding is selected. TTL indexes are single-field. On a sharded collection, all globally unique indexes must include the full shard key as a prefix; partial indexes cannot serve as shard-key indexes. Atlas tier, topology, and shard key are not chosen. See `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md` for verified constraints, index-build/write costs, and unresolved deployment choices.

DSD-010/011 conditionally approve workspace/actor/endpoint/resource scope, keyed-hash-only storage, request fingerprinting, one operation for identical concurrent requests, conflict for different fingerprints under an unexpired key, replay of the original successful response, key rotation with one write version across active instances, request-time expiry, and the proposed constraints/TTL approach subject to feasibility. DSD-008 approves 24-hour retention from the first successful response. Archived issues reject replay. Logical expiry is checked by the request path; TTL cleanup may lag. If a row remains after expiry, the request path must not replay it; exact expired-key reuse/replace semantics remain to be confirmed. Rotation uses staged read-old/write-old then read-old+new/write-new deployment; drain old writers before switching to avoid duplicate digest rows across versions. Keep previous managed secret versions available until all rows using them have logically expired plus an operational margin; the margin value remains unspecified.

**Atomicity target (DSD-011; database feasibility unapproved):** one MongoDB transaction commits generation allocation, the PENDING suggestion, the idempotency record/response snapshot, quota accounting, and outbox intent. A unique-index loser loads the winner, compares fingerprints, and replays or returns `IDEMPOTENCY_KEY_REUSED`. The transaction should recheck issue archive state and use one conditional per-issue generation allocator; a proposed `aiCategorizationGeneration` counter is not part of approved schema. Keep the transaction short and database-only. An alternative protocol requires review and evidence before owner approval. This targets at most one logical operation record per scoped key under the proposed constraints, not exactly-once queue delivery or worker execution. MongoDB transaction and deployment requirements are reviewed in `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md`.

**API concurrency invariants (approved direction; transaction validation open):** accept and dismiss are conditional terminal transitions; exactly one wins when they race. A repeat of the winning action returns existing state without duplicate activity. Accept also compares `issues.categoryRevision` with `sourceCategoryRevision`; stale category revisions cannot be overwritten. Manual category mutation and AI acceptance must serialize or fail a compare-and-set. Worker result publication checks the same source revision and only transitions the matching PENDING generation; it never writes `issues.category`. DSD-009 regeneration eligibility: PENDING/AVAILABLE block; ACCEPTED/DISMISSED/FAILED permit; archived issues reject AI categorization actions.

**Approved category migration policy (DSD-007):** include all active and archived retained issues and preserve archive status. During a compatibility phase, `category` may be null and `categoryRevision` starts at 0. Assign only where reliable existing data supports a mapping; do not infer from `type` or silently assign `OTHER`. Unclassifiable records stay unresolved until an authorized user manually selects a valid category. Record migration source/basis, outcome, actor/time, and corrections in an audit trail. Enforce required category only after verification that every retained issue, including archived issues, has a valid category. No migration or code change is performed here.

**Audit mechanism proposal:** append each successful category assignment/correction to the existing append-only `activities` collection with old/new category, actor, timestamp, and migration-run/source metadata. Keep a migration manifest for unresolved records and run-level counts; do not store unclassifiable outcomes as fabricated issue changes. Exact audit metadata schema and manifest retention require architecture/security review.
