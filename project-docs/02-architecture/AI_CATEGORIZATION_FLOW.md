# AI Categorization Flow and Technical Contract

**Status:** DSD-009 approves explicit user-triggered Issue Detail regeneration and archived-issue read-only behavior. DSD-010 conditionally approves endpoint structure/DTOs/error mappings, idempotency mechanics, and quotas, subject to technical validation. Provider-budget constraints, quota storage, operational feasibility, and other technical validation remain open. DSD-006 through DSD-008 remain unchanged. Audit tombstone details, provisional backup validation, S3 behavior, restore controls, hard-delete cascades, and job/realtime/transaction details also remain pending review. No implementation or migration is authorized.

## Approved owner decisions

- Persist issue successfully before enqueueing asynchronous categorization; AI failure does not fail issue creation.
- Show persisted suggestion states on Issue Detail; Create Issue has no AI suggestion.
- Category is a separate controlled field, distinct from issue `type`; manual and AI categorization use the same list.
- Users with issue-edit permission may accept or dismiss suggestions. Dismissal is permanent for that specific suggestion.
- Issue Detail uses persisted state as source of truth; realtime is invalidation only and clients refetch.
- Retries reuse the same categorization generation. A new generation requires explicit regeneration.
- Use dedicated accept and dismiss API endpoints.
- The DSD-006 controlled list is approved, category is required on every issue, and `OTHER` is the fallback category.
- DSD-007 requires reliable-data-only backfill across active and archived retained issues, preserves archived status, requires audit records for outcomes/corrections, and delays requiredness enforcement until every retained issue is categorized.

## $0 demo deployment availability (DSD-018)

AI categorization remains an MVP capability. DSD-018 defers paid OpenAI API execution only for the strict-$0 demo until the owner explicitly approves a no-cost provider. While no provider is enabled for this deployment:

- Manual issue category selection and editing remain fully available and use the full required DSD-006 enum.
- Issue Detail shows this clear deployment-level informational state: “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” It does not show a sample/fake suggestion or accept, dismiss, or regenerate actions.
- The unavailable state is distinct from no suggestion yet, `PENDING`, and terminal worker failure. Do not infer availability merely from a null suggestion.
- Issue creation/category updates create no AI job, outbox item, quota consumption, or `PENDING` suggestion. A direct regeneration attempt while disabled must be rejected without durable job-side effects; exact error DTO/status remain part of the conditional API contract review.
- When an owner-approved provider is later enabled in a deployment, the existing async flow and all prior DSD-002..DSD-011 rules apply. DSD-018 does not approve a provider or change the MVP requirement.

## Approved controlled category list

DSD-006 approves these stable enum values, distinct from issue type:

| Value | Requirement area used as basis |
|---|---|
| `AUTHENTICATION` | Authentication and sessions |
| `WORKSPACES_MEMBERSHIPS` | Workspace, membership, invitations, roles |
| `PROJECTS` | Project management |
| `ISSUES_WORKFLOWS` | Issue tracking, statuses, priorities, Kanban |
| `COLLABORATION` | Comments, activity, notifications, realtime |
| `ATTACHMENTS` | Private issue attachments |
| `DASHBOARD_ANALYTICS` | Dashboard overview and issue aggregates |
| `OTHER` | MVP issues that do not fit an approved category |

The enum is approved. Display labels and whether categories are global or scoped remain technical/product details to confirm. `OTHER` is the fallback when no other approved category fits, including AI categorization. AI output and manual input both validate against exactly this enum; values are not inferred from issue type.

**Validation/assignment proposal:** store a stable enum value, not a free-form label. API validates every manual category assignment/update and model result against the approved server-owned enum. Worker output must match exactly after structured validation; invalid/unknown output is a non-retryable validation failure, never coerced to `OTHER`. AI may return `OTHER` when no other approved category fits. Manual edits increment `categoryRevision`; AI acceptance uses a compare-and-set against the revision captured when suggestion became available.

**Requiredness:** category is required on issue creation. An edit request that omits category leaves the current value unchanged; an explicit null/empty category is invalid. Any issue update must leave the issue with a valid category. Manual category changes validate against the same enum, increment `categoryRevision` only on change, and record activity. Imports are not a documented MVP capability; if an import path is later approved, each imported issue must provide a valid category or an explicit user-approved source-to-category mapping. Missing/unmapped input is rejected for correction; it is not silently assigned `OTHER`.

**Approved historical-data backfill policy (DSD-007):** include active and archived retained issues and preserve their archived status. Assign a category only where reliable existing data supports it; never infer from issue type or silently assign `OTHER`. Leave unclassifiable records unresolved for authorized manual classification using the approved enum. Record source/basis, outcome, actor, timestamp, and subsequent corrections in an audit trail. Enforce database/API requiredness only after every retained active and archived issue has a valid category. No migration is authorized or performed by this documentation work.

**Proposed safe execution sequence:** inventory and snapshot counts; stage nullable category with `categoryRevision=0` without changing archived flags; backfill only reliable mappings with provenance; route remaining records to authorized manual classification; audit every assignment/correction; reconcile counts and verify zero null/invalid categories among all retained records; then enforce the required constraint only through a separately authorized migration. Any conflict or unsupported mapping remains unresolved and blocks enforcement. Rollback and detailed audit storage format need technical review before an actual migration.

## Proposed data model

Use durable MongoDB `ai_suggestions` records; Redis/BullMQ is transport only. One record represents one issue categorization generation, with retries updating the same record.

| Field | Proposed contract |
|---|---|
| `_id` | Stable suggestion ID exposed in API actions. |
| `workspaceId`, `projectId`, `issueId` | Required ObjectId references, denormalized for tenant-scoped queries; must match authoritative issue/project/workspace. |
| `generation` | Monotonic integer per issue, allocated atomically. The pair `(issueId, generation)` uniquely identifies one generation. |
| `suggestionRevision` | Monotonic integer incremented for each persisted lifecycle transition; invalidation version. |
| `status` | `PENDING | AVAILABLE | FAILED | ACCEPTED | DISMISSED`. |
| `suggestedCategory` | Approved enum value; present for `AVAILABLE`, `ACCEPTED`, and `DISMISSED`, absent for `PENDING` and `FAILED`. |
| `sourceCategoryRevision` | Issue category revision captured for stale-acceptance prevention. |
| `sourceIssueUpdatedAt` | Creation/update snapshot for diagnostics; not sole acceptance check because unrelated edits may occur. |
| `attemptCount`, `lastAttemptAt` | Updated for worker attempts in the same generation. |
| `failureCode`, `failedAt` | Sanitized stable terminal failure classification/time; no raw provider error or secret. |
| `availableAt` | Time validated result became available. |
| `acceptedBy`, `acceptedAt` | Actor/time for accepted terminal state. |
| `dismissedBy`, `dismissedAt` | Actor/time for permanently dismissed terminal state. |
| `createdAt`, `updatedAt` | Lifecycle timestamps. |

**Proposed indexes and invariants:**

- Unique `(issueId, generation)`; `generation` allocated atomically per issue.
- Query index `(workspaceId, issueId, createdAt)` for Issue Detail history/current state.
- Partial unique `(workspaceId, issueId)` where status is `PENDING` or `AVAILABLE`, preventing duplicate active suggestions.
- Operational index `(status, updatedAt)` for worker recovery/monitoring.
- Every lookup and update scopes by workspace and issue; verify project linkage from authoritative issue.
- Queue payload contains suggestion ID, issue ID, and generation only; worker reloads issue and suggestion from MongoDB.

**Retention/archive/delete:** DSD-008 conditionally approves the listed suggestion, outbox, idempotency, and ordinary issue-record retention periods. Audit tombstones, backup validation, S3 cleanup, restore controls, and issue/project/workspace hard-delete cascades remain pending review in `RETENTION_AND_DELETION_PROPOSAL.md`. Hard deletion remains unapproved product/API behavior.

**Transactional consistency proposal:**

1. Create issue transaction persists issue, initial activity, generation-1 `PENDING` suggestion, and an outbox enqueue record together. After commit, an outbox dispatcher enqueues the job. This guarantees issue persistence precedes job processing without losing work between DB write and queue publish.
2. Worker conditionally writes `AVAILABLE`/`FAILED` only when suggestion remains `PENDING` for the matching generation; duplicate deliveries cannot reopen a terminal state.
3. Accept transaction conditionally checks suggestion `AVAILABLE`, issue `categoryRevision == sourceCategoryRevision`, current issue access/edit permission, and category validity; then updates `issues.category`, increments `categoryRevision`, marks suggestion `ACCEPTED`, and appends activity atomically.
4. Dismiss transaction conditionally changes `AVAILABLE` to `DISMISSED` and writes actor/time. Same-action repetition is idempotent; opposite terminal action conflicts.
5. Regeneration transaction checks permission, no active generation, allocates next generation, creates `PENDING` suggestion and outbox record atomically.

If deployment transaction guarantees are unavailable, an equivalent conditional-write/outbox recovery design must be documented before implementation; do not weaken the invariants.

## Lifecycle, retry, and concurrency

```text
PENDING -> AVAILABLE -> ACCEPTED
                    -> DISMISSED
PENDING -> FAILED
FAILED / ACCEPTED / DISMISSED --explicit regenerate--> new PENDING generation
```

- Automatic retries retain the same generation and suggestion ID. Retry count/backoff remain bounded per `BACKGROUND_JOBS.md`.
- A user-visible or API-triggered retry never resets a failed/dismissed/accepted record. It explicitly creates a new generation. Existing `POST /issues/:issueId/ai-categorization` is proposed for this regeneration operation.
- Regeneration is rejected with conflict while a generation is `PENDING` or `AVAILABLE`. An idempotency key deduplicates repeated regeneration requests; same key returns the original generation, different key while active conflicts.
- Accepted and dismissed records remain terminal forever. A later generation does not alter prior dismissal/acceptance history.
- Worker only writes suggestion state; only accepted API action changes issue category.
- Before publishing output, worker checks issue is present, not archived, and source category revision remains the captured revision. If stale, set `FAILED` with `STALE_INPUT`; do not show as available and do not auto-regenerate.
- If category changes after suggestion becomes `AVAILABLE`, acceptance compares `categoryRevision`, returns conflict, and preserves the manual value. A new suggestion requires explicit regeneration.
- Concurrent accept/dismiss requests use conditional state transition; first committed action wins. Duplicate same-action request returns current terminal state. Opposite action returns `409` with current suggestion state.
- Transient provider/queue failures retry the same generation. Exhausted or non-retryable failures become durable `FAILED`, visible to Issue Detail and operations. Recovery is explicit regeneration by an authorized editor; no automatic new generation.

## Proposed API contracts

All shapes below are proposed until final owner/API approval. Session authentication, authoritative resource lookup, tenant scope, and centralized permission enforcement are mandatory. No client-supplied actor/workspace/role is trusted.

### Read suggestions

`GET /issues/:issueId/ai-suggestions`

Requires authenticated issue-read permission and workspace/project access. Proposed response:

```json
{
  "success": true,
  "data": {
    "issueId": "...",
    "category": "ISSUES_WORKFLOWS",
    "categoryRevision": 0,
    "suggestions": [
      {
        "suggestionId": "...",
        "generation": 1,
        "status": "AVAILABLE",
        "suggestedCategory": "ISSUES_WORKFLOWS",
        "stale": false,
        "createdAt": "ISO-8601",
        "availableAt": "ISO-8601",
        "acceptedAt": null,
        "dismissedAt": null,
        "failedAt": null,
        "failureCode": null
      }
    ]
  }
}
```

Return history in generation order, including terminal records, to preserve durable dismissal/history; only authorized issue members can read. DTO field names are proposals.

### Accept

`POST /issues/:issueId/ai-suggestions/:suggestionId/accept` with empty JSON body.

Requires existing issue-edit permission (`ADMIN`, `PROJECT_MANAGER`, `DEVELOPER`, `QA` per baseline matrix; `VIEWER` denied), plus tenant/project access. No user-supplied category, actor, or revision is accepted. On success return authoritative issue `category`/`categoryRevision` and suggestion state `ACCEPTED`. Proposed errors: `401` unauthenticated, `403` denied, `404` scoped issue/suggestion missing, `409` stale revision or opposite/terminal action, `422` invalid stored enum invariant, `500` unexpected failure. Repeated accept after accepted is idempotent and returns current state.

### Dismiss

`POST /issues/:issueId/ai-suggestions/:suggestionId/dismiss` with empty JSON body.

Requires issue-edit permission under owner decision. No issue mutation. On success return authoritative suggestion state `DISMISSED`; same-action repeat returns current state. `409` for already accepted or invalid transition; other errors follow standard envelope. Dismissal persists permanently for that suggestion.

### Explicit regeneration

`POST /issues/:issueId/ai-categorization` is the owner-approved explicit user-triggered MVP regeneration action on Issue Detail (DSD-009). It requires issue-edit permission and an `Idempotency-Key` header. Empty body. Returns `202 Accepted` with `{ issueId, suggestionId, generation, status: "PENDING" }`. PENDING/AVAILABLE block a new generation; ACCEPTED/DISMISSED/FAILED permit one. Same key/fingerprint replays the original successful response. Archived issues are read-only: accept, dismiss, and regenerate return `409 ISSUE_ARCHIVED`. DSD-010 conditionally approves limits of one regeneration per issue per 10 minutes and five per actor per workspace per hour, with `429 REGENERATION_RATE_LIMITED`; provider budget, quota storage, and operational feasibility remain under technical review.

### Error behavior and idempotency — conditionally approved; technical validation open

Use the standard response envelope. Never reveal raw model/provider errors. DSD-010 conditionally approves the endpoint structure, DTOs, error mapping, idempotency scope by workspace/actor/endpoint/resource, keyed-hash-only key storage, request fingerprinting, identical concurrent request deduplication, conflict for different fingerprints under an unexpired key, replay of the original successful response, and DSD-008's 24-hour retention. Technical validation remains open for fingerprint canonicalization, exact keyed-hash implementation, expiry/TTL boundary details, and feasibility. Same-action accept/dismiss repeats return current persisted terminal state without duplicate activity or category side effects; the first valid terminal transition wins, while the opposite action conflicts. Regeneration replay returns the original successful response; it does not count as another generation or bypass quotas.

## Background-job contract

- After successful issue persistence, create generation 1 `PENDING` and an outbox entry as part of durable transaction; dispatcher enqueues after commit.
- Retries use the same `(issueId, generation, suggestionId)` and bounded backoff. Proposed worker threshold is three total attempts: initial attempt plus two retries, delayed approximately 30 seconds then 2 minutes with jitter. Do not retry invalid enum output or other deterministic validation errors; record `FAILED`. These limits/classification need owner/operations approval. Retries never increment generation.
- Explicit regeneration uses the API contract above to create the next generation and outbox event. Reject if an active generation exists.
- Unique generation and partial active-suggestion indexes prevent duplicates. Worker conditional update is only from matching `PENDING` generation.
- Duplicate completion after `AVAILABLE`, `FAILED`, `ACCEPTED`, or `DISMISSED` is a no-op. Worker cannot mutate issue category.
- Worker validates model output against the approved enum; invalid output records a safe failure code according to retry classification.
- Stale/archived/missing issue does not produce an available suggestion. Exhausted failures persist `FAILED` and are observable; authorized editor can explicitly regenerate.
- Proposed outbox dispatcher retries delivery up to 10 attempts with exponential backoff capped at 5 minutes, then raises an operational alert and leaves the record available for operator recovery rather than deleting it. A reconciler scans pending outbox items at a proposed 60-second interval and idempotently dispatches the same generation. Worker recovery uses durable state; Redis loss cannot erase suggestion truth. These thresholds need approval.

## Realtime invalidation and Issue Detail

**Proposed minimal event:** `ai_suggestion:invalidated`. Use the standard event envelope; `resourceId` is the issue ID. `data` is `{ "suggestionId": "...", "generation": 1, "suggestionRevision": 2 }`. Increment `suggestionRevision` on each durable lifecycle transition. No category, prompt, model output, or failure detail is broadcast. Event name/revision field remain technical proposals; delivery direction (invalidate then refetch) is owner-approved.

- Publish only after MongoDB state commits, preferably through the existing outbox/reliable event mechanism.
- Emit to authorized `issue:{issueId}` room only after session and project/workspace membership authorization. Server derives workspace/project IDs from the issue. Do not trust client room joins; enforce tenant isolation on every read and mutation.
- On event, client invalidates Issue Detail suggestion and issue cache and refetches persisted issue plus `GET /issues/:issueId/ai-suggestions`. Event payload is not state truth.
- On socket reconnect, Issue Detail always refetches authoritative persisted state. Initial load displays persisted loading/pending/available/failed/accepted/dismissed states.
- Suggestion read failure does not hide issue details. Show a recoverable suggestion-region error; retry by refetch, not by enqueuing a new generation.

## Security and concurrency review

- **Tenant isolation risk:** suggestion IDs and event data must never bypass issue/workspace/project authorization. Resolve all relationships server-side and scope every query by authoritative workspace/issue context.
- **Privilege risk:** UI visibility is not authorization. Accept, dismiss, regenerate, and manual category mutation enforce the centralized issue-edit policy; the read endpoint enforces issue-read access.
- **Sensitive inference risk:** AI prompt/result and provider errors are not sent in realtime events or exposed in failure DTOs. Only validated category and safe lifecycle metadata are returned.
- **Lost enqueue risk:** issue/suggestion/outbox atomicity prevents a committed issue from silently losing its categorization job. Dispatcher retries are idempotent.
- **Duplicate/race risk:** unique generation/active constraints plus conditional transitions prevent duplicate active suggestions and conflicting terminal actions. Competing accept/dismiss actions have one winner.
- **Stale overwrite risk:** category revision/source checks prevent acceptance from replacing a newer manual choice; worker cannot mutate the issue category.
- **Replay risk:** action endpoints are state-idempotent; regeneration requires a scoped idempotency key. Key scope, expiration, and replay response must be reviewed before final API approval.

These mitigations are proposed contract requirements; validate implementation feasibility against MongoDB transaction/index support and the selected deployment before approval.

## Remaining technical validation and owner review

1. Validate DSD-010's conditional API schemas/error codes and documentation consistency.
2. Validate fingerprint canonicalization, keyed-hash implementation, expiry/TTL handling, and post-expiry key reuse. DSD-008's 24-hour retention itself is approved.
3. Validate quota storage and operational feasibility across devices/sessions, and define provider-budget constraints. DSD-010 conditionally approves the numerical limits.
4. Confirm Mongo transaction/outbox guarantees and conditional-update/index feasibility.
5. Define handling when an issue is archived while a categorization generation/job is already PENDING. DSD-009 says archived issues are read-only and the accept/dismiss/regenerate operations are rejected; it does not specify cancellation or terminal handling for an in-flight worker.
6. Resolve the remaining DSD-008 conditions: audit tombstone minimization/identity/workspace deletion, backup validation, S3 behavior, restore controls, and proposed hard-delete cascades. Hard deletion remains unapproved.
7. Confirm display labels and global versus scoped category list behavior.
8. Review proposed worker retry thresholds/classification/reconciliation and realtime event publication details.

Until these are approved and documentation is finalized, DPLAN-021 remains in progress. DPLAN-004..DPLAN-008 remain blocked until editable Stitch source and actual responsive exports exist. Implementation remains unauthorized.

## API reliability and regeneration review — conditional approval recorded in DSD-009/DSD-010

### Proposed operation semantics

- `GET /issues/:issueId/ai-suggestions` returns authoritative issue category/revision and the latest generation or `null`; it does not return an unbounded history. Each response is persisted-state truth. `stale` is derived by comparing current category revision with the suggestion's captured source revision.
- Dedicated accept and dismiss POST routes accept no client-selected category, actor, role, workspace, or revision. Same-action repeats return persisted terminal state without duplicate activity or category mutation. Competing accept/dismiss transitions use a conditional transaction; the first valid terminal transition wins. The loser receives a conflict with safe current state.
- Accept atomically requires `AVAILABLE` and matching category revision, updates category and revision, records actor/time and activity, and transitions the suggestion. If a manual category update wins first, acceptance fails with `409 CATEGORY_REVISION_CONFLICT`; if the suggestion is no longer the current actionable generation, return `409 SUGGESTION_STALE`. If acceptance wins first, a later manual update may change category normally. Worker processing never writes issue category.
- Dismissal is permanent for that generation and does not change category. A later generation can only be created through explicit regeneration.
- Regeneration is a proposed user-facing operation for an issue editor. Issue creation creates generation 1 after persistence; worker retries reuse it. Explicit regeneration allocates the next generation only after the current generation is terminal. PENDING or AVAILABLE blocks a distinct new request. Same idempotency key/fingerprint replays the existing generation. A FAILED generation is terminal and may be followed by explicit regeneration; this never happens automatically.

### Idempotency proposal

Require an opaque high-entropy key only on explicit regeneration. Store only a keyed hash/digest, canonical fingerprint, request scope, response status, and a reference to the created suggestion/generation. Proposed scope is workspace + authenticated actor + method + route template + issue ID + key digest. Same key and same fingerprint replays the original response; same key with a different fingerprint conflicts. Unique-index arbitration gives concurrent duplicates one created generation and makes other callers replay it. Commit the idempotency result with generation and outbox intent before returning 202, so a lost network response can be recovered. DSD-008 approves 24-hour retention from the first successful response; timestamp anchoring, expired-but-not-yet-TTL-deleted rows, and post-expiry reuse behavior remain technical proposals. After logical expiration, a reused key is a new request, still subject to active-generation and quota checks. Do not log raw keys.

### Regeneration and abuse-control proposal

DSD-009 approves a user-triggered Issue Detail regeneration UI and existing issue-edit permission. PENDING/AVAILABLE block it; ACCEPTED/DISMISSED/FAILED permit it. DSD-010 conditionally approves one regeneration per issue per 10 minutes and five per actor/workspace per hour, enforced across devices/sessions with no ordinary-user exemption. Provider-budget constraints, quota storage, window implementation, and operational feasibility remain for technical review. A successful idempotent replay is not another generation and does not count as a new regeneration.

### Security and concurrency risks

- Object ID guessing can leak issue/suggestion existence unless every route scopes to authenticated workspace/project access and uses scoped 404 behavior.
- Weak keys or raw-key logging can enable replay or expose correlation tokens. Require high-entropy keys, keyed hashing, redaction, and bounded key length.
- Non-atomic quota checks, idempotency inserts, generation allocation, and outbox writes can duplicate work or lose jobs; transaction/unique-index/reconciliation feasibility needs review.
- Accept/dismiss races and manual category edits can lose user intent without conditional state/revision checks. Enforce first-terminal-transition-wins and compare-and-set category revision.
- A stale worker must not publish a suggestion against changed category state; recheck source revision before AVAILABLE and make stale results terminal without mutating category.
- Replayed responses must not repeat activity, notifications, or job enqueue side effects. Persist and return the original operation result.
- A provider outage after durable 202 is a job lifecycle state, not a request failure. Distinguish inability to commit durable intent (503) from an accepted job that later reaches FAILED.

### Owner questions

1. Validate the conditionally approved endpoint DTOs/error mappings and ensure documentation and eventual API behavior are consistent.
2. Validate exact request fingerprint and keyed-hash implementation, 24-hour timestamp/expiry behavior, and post-expiry key reuse.
3. Validate quota storage and operational feasibility for the approved limits across devices and sessions; resolve provider-budget constraints.
4. Confirm transactional generation/outbox/idempotency writes and atomic accept/dismiss/category-revision changes against platform capabilities.
5. Keep DSD-008 conditional items open: audit tombstone privacy, backup validation, S3 deletion/version behavior, restore replay/isolation, and proposed hard-delete cascades.

These proposals do not approve hard deletion, migrations, or implementation. DPLAN-021 remains IN_PROGRESS.
