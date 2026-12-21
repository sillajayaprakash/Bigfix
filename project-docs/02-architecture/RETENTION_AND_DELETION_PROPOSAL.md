# DPLAN-021 Retention and Deletion Proposal

**Status: CONDITIONAL APPROVAL (DSD-008).** DSD-008 approves the listed retention periods for AI suggestions, outbox records, idempotency records, and ordinary issue-linked records. It also requires restore deletion replay and tenant-isolation verification before traffic/jobs resume, and fenced/resumable/observable/retry-safe cascades for any future deletion. Audit tombstone details, backup validation, S3 version behavior, restore controls, and hard-delete cascades remain pending review. DSD-006 and DSD-007 are unchanged. Hard deletion remains a proposed capability, not an approved product/API feature. No code, migration, or implementation is authorized.

## Existing documentation findings

- `SECURITY_REQUIREMENTS.md` requires backups and restore testing and says retention/deletion must be defined before production; it sets no periods.
- `DATABASE_SCHEMA.md` calls activities append-only but does not set a retention period or define hard-delete cascades. Projects support archive; issues support archive/soft-delete. No project/workspace hard-delete workflow is specified.
- Attachments use private S3 and MongoDB metadata, but no S3 versioning/deletion SLA or backup behavior is documented.
- `BACKGROUND_JOBS.md` requires bounded retries, terminal-failure visibility, idempotency, and an outbox or reliable enqueue strategy, but has no outbox retention period.
- The AI flow proposes `ai_suggestions`, outbox and idempotency records; none have been implemented or approved as schemas.
- `DECISION_LOG.md` contains approved DSD-006/007. DSD-007 requires auditable backfill outcomes/corrections but does not approve audit storage or retention.

## Retention comparison

Approval status is shown per row. Approved periods remain subject to their stated conditions; technical behavior and hard-delete policies remain proposals.

| Record/data | Proposed retention | Basis and disposition |
|---|---|---|
| AI suggestions: `PENDING` | No automatic expiration | **Approved by DSD-008.** Unresolved active work is not silently expired. Parent-delete effect remains a separate pending cascade proposal. |
| AI suggestions: `AVAILABLE` | Parent issue lifetime | **Approved by DSD-008.** No TTL; hard-delete behavior remains proposed. |
| AI suggestions: `ACCEPTED`, `DISMISSED` | Parent issue lifetime | **Approved by DSD-008.** No TTL; hard-delete behavior remains proposed. |
| AI suggestions: `FAILED` | Parent issue lifetime | **Approved by DSD-008.** No TTL; do not store raw provider errors. |
| Outbox: pending/retrying | No automatic expiration until dispatched or resolved | **Approved by DSD-008.** Alert on age; unresolved records are retained. |
| Outbox: completed/dispatched | 30 days after dispatch, then purge | **Approved by DSD-008.** Stable generation uniqueness remains in suggestion data after outbox purge. |
| Outbox: failed/abandoned | 90 days after operator resolution, then purge | **Approved by DSD-008.** Unresolved records do not enter this expiry window; operator disposition must be recorded. |
| Outbox: deletion-canceled | 30 days after deletion completes, then purge | **Approved by DSD-008.** Deletion-control records remain until cleanup finishes. |
| API idempotency records | 24 hours from first successful response | **Approved by DSD-008.** Keep hashed keys and scoped metadata, never raw keys. |
| Issue comments, attachment metadata, ordinary activity, linked notifications | Parent issue lifetime | **Approved by DSD-008**, subject to an approved hard-delete cascade. Archive preserves these records. |
| DSD-007 backfill/correction audit | One-year post-delete tombstone proposal | **Pending privacy/technical review.** Minimization, pseudonymization, actor identity and workspace-deletion behavior are unresolved. |
| Database backups / point-in-time recovery | Provisional target: daily encrypted snapshots for 35 days; PITR window 7 days | **Conditional by DSD-008.** Pending privacy and operational validation. |
| Deleted S3 attachment objects/versions | No approved period | **Pending cloud/security review.** Validate live objects, noncurrent versions, delete markers and object-lock constraints. |

## Proposed hard-delete lifecycle and cascades

Hard deletion is not an approved product/API feature. The following is a pending technical proposal for any separately approved deletion workflow. DSD-008 requires any future cascade to be fenced, resumable, observable and retry-safe across MongoDB, S3, queues and realtime access; it does not approve deletion scope or endpoints.

1. **Authorize and fence.** Verify actor permission and tenant ownership. Create a durable deletion operation/tombstone and mark the target `DELETING` so new mutations, suggestion generation, uploads, downloads and job publication are rejected. This must be idempotent.
2. **Revoke access first.** Remove resource access and invalidate Socket.io room authorization immediately. Existing clients receive only a minimal deletion invalidation if still authorized; subsequent reads return scoped not-found. Do not rely on an event to revoke access.
3. **Stop queued work.** Mark undispatched categorization outbox items canceled for the deletion operation. A worker that races with deletion checks the tombstone and authoritative parent state before every write; it must not create/update a suggestion after deletion begins. Duplicate deliveries become no-ops. Keep operational deletion work durable until completed.
4. **Delete issue-linked records.** Hard issue deletion removes the issue, comments, attachment metadata, issue-linked notifications, ordinary activities, suggestions in all lifecycle states, and issue-scoped idempotency records. Cancel issue categorization/notification outbox records after fencing them; retain canceled records for the proposed 30 days after deletion completion. Create separate durable deletion-control/outbox records that are not cascaded with the issue and remain until S3/child cleanup is complete, then follow their retention period. Deny attachment downloads immediately; remove S3 objects asynchronously. Preserve only the restricted, minimized DSD-007 audit tombstone for the proposed one-year period. The purge must be repeatable and leave no orphaned live child records.
5. **Project deletion.** Project hard deletion first fences the project, then applies issue deletion cascades to all child issues and their comments, attachments, notifications, activities, suggestions, and categorization jobs; removes project metadata and project-scoped labels; revokes project rooms. Keep the project deletion operation and its cleanup jobs until complete. Existing project archive remains distinct and preserves data.
6. **Workspace deletion.** Workspace hard deletion fences workspace, revokes all workspace/project/issue rooms and access, and cascades through memberships, invitations, projects, issues, comments, attachments, notifications, activities, labels, suggestions, and business outbox/idempotency work. Preserve the independent deletion-control operation until S3 and child cleanup completes. Workspace-owned S3 objects are purged by durable deletion jobs. Existing docs do not define workspace deletion, so permissions and product behavior require separate approval.
7. **Reconcile and audit.** Record operation outcome, per-resource counts, failures/retries and completion timestamp in a restricted deletion manifest. Reconcile database references, outbox work, S3 objects, search/cache copies if added, and tombstone/audit records. Do not mark complete while required child cleanup is unresolved.

### Audit-record distinction

Ordinary issue activity and comments are product records and follow the parent cascade proposal. DSD-007 migration outcomes/corrections must remain auditable, so the proposal preserves a separate minimized audit tombstone after hard deletion for one year. This can conflict with privacy erasure expectations; owner/legal review must decide whether actor references are retained, pseudonymized, or erased and whether workspace deletion shortens this period. No personal content should be copied into the tombstone.

## Active work, races and orphan prevention

- **Issue deletion vs worker:** deletion tombstone/fence wins. Worker checks issue/tombstone and suggestion generation in the same conditional write; a late/duplicate completion no-ops. If deletion starts after a worker commit, cascade removes the suggestion.
- **Deletion vs regeneration:** regeneration verifies issue/project/workspace are active and no deletion tombstone exists in the transaction. A racing request either commits before deletion and is subsequently cascaded, or is rejected after the fence.
- **Deletion vs outbox dispatcher:** dispatcher conditionally claims only non-canceled records. If a job was already published, worker’s authoritative check prevents resurrection. Deletion outbox is separate and remains retryable until S3 and child cleanup complete.
- **Retries:** same generation and same idempotency identity; deletion does not create a replacement generation. Duplicate deliveries after parent deletion are no-ops, not new failed suggestions.
- **Orphans:** periodic reconciler compares suggestions/outbox/attachments against parent records and deletion manifests. Orphans are quarantined/reported and removed only through the approved retention policy; never reattach by guessing IDs.
- **Large cascades:** project/workspace deletion may exceed one database transaction. Proposed workflow uses a durable operation state, batches children, preserves a `DELETING` fence, and only reports completion after reconciliation. Exact atomicity/availability tradeoff requires architecture review.

## Backup and restore proposal

- Encrypt snapshots and PITR data at rest and in transit; restrict restore access and log restore actions. Existing security requirements already require backups and restore testing.
- Proposed schedule: daily snapshots, 35-day snapshot retention, and 7-day PITR. No exact periods are approved.
- Keep a restricted deletion ledger/tombstone stream outside the point-in-time image being restored, with enough durability to replay all deletes after the backup timestamp. Proposed ledger retention is at least the maximum backup/PITR window plus 30 days; no content fields.
- Restore to an isolated environment first. Replay tombstones/deletion operations after the snapshot timestamp; suppress outbox jobs for deleted resources; reconcile suggestions, comments, attachments and notifications; remove S3 objects/versions; validate tenant isolation; only then reopen traffic.
- DSD-008 condition: neither application traffic nor background jobs resume until deletion replay is complete and tenant-isolation verification passes.
- A restore must not resurrect deleted issues or re-enqueue their AI jobs. Idempotency records restored from backup must not cause stale responses; expire/reconcile records using creation time and deletion ledger.
- Backups containing deleted data age out on the proposed schedule. This does not guarantee immediate erasure from immutable snapshots. Legal/privacy policy must decide whether cryptographic erasure or a shorter backup window is required and whether the 35-day maximum is acceptable.
- Test restores should use isolated, access-controlled data and must not send email, notifications or AI jobs to production users.

## Risks and unresolved questions

| Area | Risk / question |
|---|---|
| Legal/privacy | Jurisdiction, deletion rights, audit obligations, and backup erasure requirements are not documented. Is a one-year minimized audit tombstone permissible? |
| Security | Deletion ledger, backup exports and audit tombstones can retain identifiers. Who can access them, how are they encrypted, and what is the approved retention? |
| Operations | 30-day outbox, 90-day resolved failure, 24-hour idempotency, 35-day backups, and 7-day PITR are proposed values requiring SLO/cost review. |
| Data integrity | Cascade completeness across MongoDB, S3, queues, caches, realtime rooms and backups needs reconciler/restore evidence before implementation. |
| Concurrency | Project/workspace large cascades cannot be assumed transactionally atomic. Deletion fences, batch ordering and partial failure recovery need an approved state machine. |
| Audit | DSD-007 requires outcome/correction auditability; detailed manifest fields and treatment of actor identity after deletion remain open. |
| Product/API | Issue/project/workspace hard-delete routes and permissions are not defined. Archive exists and must not be treated as deletion. |
| Backups | S3 versioning and object-lock behavior are unspecified. Backup retention is not necessarily the same as live S3 object retention. |

## Conditions still requiring review

1. Define minimization, pseudonymization, actor identity handling and workspace-deletion behavior before approving the one-year DSD-007 audit tombstone proposal.
2. Validate the provisional 35-day snapshot / 7-day PITR target with privacy and operations; decide deletion-from-backups and cryptographic-erasure requirements.
3. Validate deletion of live S3 objects, noncurrent versions and delete markers; resolve object-lock constraints and any cleanup target.
4. Complete restore controls for deletion replay and tenant-isolation verification before restored traffic or jobs resume.
5. Review/approve the proposed issue/project/workspace hard-delete cascade, authorization, state machine and reconciliation. Hard deletion remains unapproved product/API scope.

This proposal does not change DSD-006/DSD-007, authorize deletion features, migrations or implementation, or close DPLAN-021.
