# User Flows

## Registration and first workspace
1. User submits name, email, and password.
2. Server validates and hashes password using Argon2id.
3. User verifies email according to configured policy.
4. User creates a workspace.
5. Creator becomes workspace `ADMIN`.
6. User creates the first project.

## Invite member
1. Admin enters email and role.
2. Server checks admin permission and duplicate/pending invitation.
3. Server stores a hashed, expiring invitation token.
4. Email job sends invitation URL.
5. Invitee authenticates or registers.
6. Server validates token, expiry, email, and workspace state.
7. Membership is created; invitation is marked accepted.

## Create issue
1. User opens create issue form from a project.
2. UI loads valid project labels and eligible assignees.
3. User enters title, description, type, required category, priority, severity, and optional details. Category is chosen from the controlled category enum and is distinct from issue type.
4. Client validates for usability; server validates authoritatively.
5. Server checks membership and project access.
6. Server allocates issue key atomically.
7. Server persists issue and initial activity.
8. Server enqueues notification and, only when an approved provider is enabled for the deployment, optional AI categorization jobs. With no provider enabled, it creates no AI job, outbox item, quota consumption, or pending suggestion.
9. API returns persisted issue; UI updates from server response.
10. Authorized clients receive real-time event after persistence.

### Optional asynchronous AI issue categorization (post-persistence)

1. The user submits the issue; the server validates it and persists the issue and initial activity.
2. After persistence, the server enqueues an optional categorization job. Issue creation succeeds independently of AI availability.
3. The persisted issue is returned and the user can continue to Issue Detail. Create Issue does not show an in-form AI suggestion.
4. Issue Detail loads the persisted issue and suggestion state. Pending categorization may be shown without blocking issue content. Realtime invalidation triggers a refetch; reconnect also refetches persisted state.
5. When a validated suggestion is available, Issue Detail shows it separately from the current category. Manual and AI category choices use the same DSD-006 enum, distinct from issue type; `OTHER` is the fallback category.
6. A user with issue-edit permission can explicitly accept or dismiss. Acceptance applies the suggestion through the dedicated accept action. Dismissal is permanent for that specific suggestion and leaves the issue category unchanged.
7. On terminal worker failure, keep the issue available and show failure without changing category. Automatic retries reuse the same generation. A new generation occurs only after an explicit regeneration action.

**Unavailable in the $0 demo (DSD-018):** paid OpenAI execution is deferred until an owner-approved no-cost provider exists. Manual category selection and editing remain fully usable with no provider. Issue Detail shows: “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” It shows no sample suggestion and no accept, dismiss, or regenerate action. This is deployment unavailability, distinct from an empty suggestion state or a job failure. Issue creation and category changes do not create categorization jobs or pending suggestion records while unavailable.

The UI lifecycle is **pending → available → accepted or dismissed**, with **failed** as an alternative outcome. Each suggestion remains associated with its persisted issue. Detailed API DTOs, retention, idempotency, retry, and event details remain proposals in `../02-architecture/AI_CATEGORIZATION_FLOW.md`. AI reproduction-step generation, title generation, priority suggestion, and description improvement remain outside MVP scope and must not appear as active controls.

**Regeneration flow (DSD-009):** an issue editor may deliberately trigger regeneration from Issue Detail. It is never automatic. PENDING/AVAILABLE block regeneration; ACCEPTED/DISMISSED/FAILED permit a new generation. A retry or page refetch never creates a generation. Archived issues are read-only for these actions. API reliability details are conditionally approved under DSD-010 and remain subject to technical validation.

### Required category on all issue records

- Create Issue requires a category selection before submission; AI does not supply a pre-submit value.
- Editing an issue cannot clear category. The user may retain it or explicitly select another controlled value.
- Imports are not currently a documented MVP flow. Any future approved import must provide an approved category for every row or a user-configured source mapping. Rows without a valid mapping are held for correction; no row is silently assigned `OTHER`.
- Historical backfill includes active and archived retained issues and preserves archived status. Use reliable existing data only; do not infer from type or silently assign `OTHER`. Unclassifiable records remain unresolved for authorized manual classification. Record outcomes/corrections for audit, then enforce requiredness only after all retained records are valid. See `../02-architecture/AI_CATEGORIZATION_FLOW.md`; this documentation does not authorize migration execution.

## Change issue status
1. User selects a status.
2. Server checks role and allowed transition.
3. Server updates issue and creates activity record.
4. Server publishes event after durable write.
5. Clients reconcile query cache with event or refetch authoritative record.

## Upload attachment
1. User selects an allowed file.
2. API checks issue access, file size, and declared type.
3. API creates short-lived presigned upload URL and unique object key.
4. Browser uploads directly to private S3.
5. Client confirms upload.
6. Backend verifies object metadata and file signature where feasible.
7. Attachment metadata is stored in MongoDB.
8. Authorized users request short-lived download URLs.
