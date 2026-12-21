# DPLAN-021 MongoDB Transaction and Index Feasibility Review

**Status:** Documentation review only. MongoDB platform capabilities below are verified against current MongoDB documentation. BugTrack's Atlas project/cluster configuration was not available for inspection, so no tier, version, topology, FCV, concern setting, or transaction test is claimed as deployment-verified. DSD-006 through DSD-011 remain unchanged. DPLAN-021 remains IN_PROGRESS; implementation, migrations, index creation, and database feasibility approval remain unauthorized.

## Summary

MongoDB supports multi-document transactions across multiple collections on replica sets and sharded clusters. A standalone `mongod` is insufficient; a multiple-node replica set or sharded deployment is required. Atlas M10/M20 Dedicated tiers support replica sets and full Atlas features; M30+ supports replica set or sharded topology and is the Atlas recommendation for production. These are Atlas product facts, not an approved BugTrack tier selection. The project docs currently select MongoDB Atlas and Mongoose but specify no tier, MongoDB version/FCV, replica-set node configuration, or Atlas project/cluster.

The six logical writes (generation allocation, suggestion, idempotency snapshot, quota usage, outbox intent, and relevant condition checks) can fit a short transaction in principle if all collections are on the same deployment and no external call is included. The required atomicity has not been demonstrated in BugTrack. Redis enqueue cannot join the MongoDB transaction; the outbox remains necessary, and dispatch remains at least once.

## Evidence classification

### Verified MongoDB / Atlas capabilities

| Capability | Verified fact | Effect on BugTrack |
|---|---|---|
| Transaction topology | Multi-document transactions are supported on replica sets and sharded clusters; standalone deployments do not support transactions. A multi-node replica set is required. | The DB topology must be transaction-capable. A standalone dev database cannot validate this transaction. |
| Atlas tiers/topology | Atlas M10/M20 Dedicated clusters support replica sets only and otherwise provide full Atlas feature access. Atlas M30+ supports replica set and sharded deployments; Atlas recommends M30+ for production and permits M10/M20 for low-traffic production. | M10+ Dedicated is a reasonable production-capability floor recommendation if low traffic is accepted; M30+ is the platform's production recommendation. Neither tier is owner-selected. Do not infer that a transaction requires M10 specifically. |
| Free/Flex | Atlas Free/Flex expose a subset of Atlas features and limited metrics/alerts. The reviewed docs establish no BugTrack-specific Free/Flex entitlement or operational sufficiency. | Do not claim that a Free/Flex cluster meets the operational contract. Confirm current tier feature availability before using it for feasibility evidence. |
| Atomicity | Transactions commit all transactional changes or roll them all back. MongoDB does not extend this transaction to Redis/BullMQ or an external provider. | Database operation state and outbox intent can be atomic; queue delivery is separate and at least once. |
| Transaction concern | Transaction-level read/write concern applies; individual write operations in a transaction must not set their own write concern. `snapshot` plus `majority` commit provides a synchronized snapshot of majority-committed data, including across shards. | Proposed options are `readPreference: primary`, `readConcern: snapshot`, and transaction-level `writeConcern: majority`, subject to deployment review. |
| Lifetime/size | Atlas default transaction lifetime is 60 seconds. Transactions exceeding their configured lifetime are aborted. Modern transactions are not constrained by one 16 MB total oplog entry, but every BSON document/oplog entry must remain within its document limit; cache pressure and runtime still constrain size. | Keep the transaction to small metadata writes; no model/provider/network call, queue publish, or long computation inside it. No planned document is large, but actual schema/quotas need review. |
| Transaction retries | Node driver's convenient callback API retries the transaction for `TransientTransactionError` and retries commit for `UnknownTransactionCommitResult`. Core API requires those retry loops to be implemented by the application. | Use a documented driver/Mongoose transaction helper and preserve same idempotency key across HTTP retries. Callback may run more than once; it must have no external side effects. |
| Mongoose session | Every operation must use the transaction session. Mongoose 8.4+ offers optional AsyncLocalStorage session propagation; otherwise session must be explicitly passed. Parallel operations within a transaction are unsupported/undefined. | Pin the actual Mongoose version and use explicit session propagation unless AsyncLocalStorage behavior is deliberately selected and verified. Execute transaction operations sequentially, never with `Promise.all`. |
| TTL cleanup | TTL indexes are single-field and cleanup is asynchronous; expired documents are not guaranteed to disappear immediately and deletion can lag under load. On replica sets, TTL deletion runs on the primary. | Application request-time expiry is authoritative. TTL is storage cleanup only. Expired rows must not replay while awaiting TTL deletion. |
| Partial unique indexes | A unique partial index enforces uniqueness only for documents included by its filter. Partial index predicates support `$in`. | Filter suggestion uniqueness to exactly `status in [PENDING, AVAILABLE]`; terminal states are not active. Queries relying on the partial index must include a compatible predicate. |
| Sharded uniqueness | A sharded collection can enforce a unique index across shards only if the full shard key is a prefix of the unique index. Partial shard-key indexes are not supported as shard-key indexes. | If sharding is selected, every unique index needs the shard key prefix. For example, if `workspaceId` is the shard key, include it first in idempotency, generation, active-suggestion, and outbox unique indexes. Shard-key choice is not approved. |
| Index operational impact | Indexes consume storage and add write work. Building indexes under write load can reduce write performance and take longer. Unique builds fail where existing data violates uniqueness; sharded index consistency requires care. | Index count/write amplification and pre-existing duplicates must be checked before any separately authorized index build. No index build was run. |

### Not verified for BugTrack

- No Atlas project/cluster was inspected. Current deployment tier, topology, cloud/region, MongoDB version/FCV, node count, storage engine, sharding, arbiters, transaction lifetime, read/write concerns, backups, and monitoring entitlements are unknown.
- The docs name MongoDB Atlas, Mongoose, and Redis/BullMQ but do not pin Mongoose or MongoDB Node driver versions. Mongoose AsyncLocalStorage support therefore cannot be assumed.
- No code, transaction, index build, workload, failover, or Mongoose session-propagation test was run. This report validates design against vendor documentation, not the deployment.

## Deployment requirement and owner choices

**Platform minimum:** a multiple-node replica set or sharded cluster; no standalone. A replica set is sufficient for this transaction shape and avoids introducing sharding before scale evidence requires it.

**Atlas recommendation (not an approved choice):** an Atlas Dedicated M10+ replica set is a candidate for production-capable low-traffic operation because M10/M20 provide full Atlas feature access; M30+ is MongoDB's stated recommendation for production. A sharded cluster is not required by this workload. If the owner selects sharding, topology and shard-key design become prerequisites for index validation. Free/Flex should not be represented as verified or approved for this contract without confirming tier limitations, transaction availability, monitoring/alert coverage, and connection limits.

Owner decisions still needed: Atlas tier, Core versus Infinite where applicable, single-region/region count, replica-set topology, production sizing, read/write concern, transaction lifetime setting, sharding policy/shard keys, monitoring level, and secret-retention margin. No Atlas configuration is confirmed by this review.

**Deployment decision brief:** `MONGODB_DEPLOYMENT_DECISION_BRIEF.md` compares candidate Atlas configurations and recommends Node 24 LTS over Node 26 pending explicit driver support evidence. It proposes Mongoose 9.13.6 and a patched 7.9.x transitive driver candidate. No exact resolved driver version is claimed without a lockfile. Its M10 replica-set / MongoDB 8.0 / FCV 8.0 and dependency choices are owner-review proposals only. They do not establish an actual deployment or close DPLAN-021. Deployment-specific verification still requires the evidence checklist in that brief.

## Atomic transaction proposal

### Transaction boundary

Inside one short MongoDB transaction:

1. Read/conditionally write the issue in its authoritative workspace/project scope, requiring `archivedAt` absent and current permission/resource state from the request layer. Increment a proposed per-issue `aiCategorizationGeneration` counter or use another proven atomic generation allocator.
2. Insert the scoped idempotency record with fingerprint, response snapshot, and the DSD-008 24-hour expiry anchor.
3. Write both quota-use records/counters (actor+workspace/hour and issue/10-minute window) in MongoDB so quota consumption joins the atomic unit. Exact counter/window schema remains open; Redis-only quota accounting cannot participate in this transaction.
4. Insert the `ai_suggestions` PENDING record for `(issueId, generation)`.
5. Insert one outbox enqueue intent with a stable dedupe identity for the suggestion/generation/event.
6. Commit. Return the stored 202 only after successful commit.

The actual `aiCategorizationGeneration` counter field and quota collections are proposals, not existing approved schema. If the existing issue record or a separate counter is used, the same atomic and uniqueness conditions apply. Do not call OpenAI, Redis/BullMQ, Socket.io, or other network services inside the transaction.

### Concurrent requests and transaction behavior

| Case | Proposed behavior |
|---|---|
| Identical same-key/same-fingerprint requests | Both may initially miss a record. Their transaction inserts contend on the scoped unique key. One commits all rows; the loser aborts, reads the winning row, rechecks authorization/resource state, and replays the stored response. |
| Same unexpired key, different fingerprint | One fingerprint wins the unique-key race. The other request aborts and returns `409 IDEMPOTENCY_KEY_REUSED`. It does not consume quota or allocate a generation. |
| Different keys race on one issue | Both conditionally target the issue generation state. Issue write conflict / active partial unique constraint serializes outcome. One creates PENDING; the other retries or reloads and returns `409 ACTIVE_GENERATION_EXISTS`. |
| Unique idempotency index violation | Abort transaction, look up the winning scoped digest, compare fingerprint, replay or return key-reuse conflict. Do not treat as generic transient error. |
| Active-suggestion unique violation | Abort; reload active suggestion and return `409 ACTIVE_GENERATION_EXISTS`. |
| `(issueId,generation)` collision | Abort and retry allocation only if the transaction error is retryable and same idempotency operation is still absent. Treat repeat collision as invariant/allocator failure; do not return success. |
| `TransientTransactionError` | Retry the entire transaction callback within bounded driver/application policy using the same incoming idempotency key. Callback must be side-effect-free outside MongoDB. |
| `UnknownTransactionCommitResult` | Retry the commit per driver semantics. If result remains unknown, do not create a new key or claim failure/success; client retry with the same key resolves persisted state. |
| Process termination before commit | MongoDB aborts/rolls back incomplete work; no success response. Retry same key. |
| Process termination after commit, before response | All logical records exist. Same-key retry replays stored response; no second generation. |
| Transient DB outage | No 202 unless commit is confirmed. If commit outcome is uncertain, same-key lookup/retry is the recovery path. |

Application-level retries do not call the provider or enqueue directly. They preserve the key and use persisted idempotency state. MongoDB driver's retryable writes do not replace the multi-document transaction's transaction/commit retry handling.

### Read/write concern recommendation

Candidate transaction options: primary read preference; snapshot read concern; majority write concern at the transaction level. MongoDB documents `snapshot` + `majority` for synchronized majority-committed reads, including sharded transactions. Do not set write concern on individual transactional writes. Validate Atlas edition and latency requirements. A write concern timeout can leave commit status uncertain; use same-key reconciliation rather than a new logical request. Whether `wtimeout` should be set and its duration remain deployment/owner choices.

## Unique-index review

| Constraint | Correctness assessment | Required caveat |
|---|---|---|
| Idempotency key | Unique `(workspaceId, actorId, endpointKey, resourceId, keyHashVersion, keyHash)` gives one winner per scoped key version. | Secret rotation must keep one write version across all active app instances. If sharded, shard-key fields must prefix unique index. Check expired-row replace race. |
| Suggestion generation | Unique `(issueId, generation)` prevents duplicate generation identity. | If sharded, include the shard key as prefix, e.g. `(workspaceId, issueId, generation)` under workspace sharding. Generation allocation must be atomic and monotonic. |
| Active suggestion | Unique `(issueId)` with partial filter `status: {$in: [PENDING, AVAILABLE]}` allows only one active suggestion per issue while retaining unlimited terminal history. | Must match the current lifecycle enum exactly. A stale/invalid status outside the filter is not protected; schema validation/transition guards remain necessary. Shard key must prefix unique key. |
| Outbox deduplication | Unique `(workspaceId, aggregateId, generation, eventType)` or equivalent stable operation identity prevents duplicate durable outbox intent. | This does not prevent duplicate queue delivery after publish-before-mark crash. Worker must remain idempotent. Shard key prefix required if sharded. |
| Idempotency expiry | Single-field TTL on `expiresAt` is supported. | TTL is delayed cleanup, not request-time validity. Do not rely on TTL to enforce 24 hours or allow reuse. A compound TTL index is unsupported. |

### Index-build and write costs

The four unique constraints and TTL index are feasible MongoDB index forms in principle. Feasibility is conditional on topology, shard-key prefix rules, existing data, deployment version, and supported partial-filter expressions. Unique index creation fails if existing records violate the constraint. Index build on write-heavy data can reduce write performance and extend build duration. Each extra index adds storage and insert/update maintenance overhead; candidate indexes should be justified by actual queries. On sharded collections, consistent build state and shard-key-compatible unique indexes require explicit review. No build or migration is authorized here.

## Archive and deletion races

- **Archive during regeneration transaction:** transaction conditionally updates the issue only when active and increments its generation counter. Archive and regeneration contend on the issue document. If archival commits first, regeneration aborts and returns `ISSUE_ARCHIVED`; if regeneration commits first, it has already created durable work before archive.
- **Archive after commit, before dispatch:** DSD-009 prohibits regeneration/replay on archived issues but does not decide cancellation/terminal treatment of the already committed generation. Dispatcher/worker must recheck archive state before expensive work and before publishing AVAILABLE. The exact status and outbox cancellation policy remains open for owner review; do not invent it as approved.
- **Archive during worker execution:** worker must use current authoritative issue state and conditional suggestion transition; stale/archive state prevents applying category. Exact failure/cancel state and retry policy remain open.
- **Duplicate queue delivery:** expected under at-least-once delivery. Dedupe by suggestion ID+generation, reload DB state, and only transition matching PENDING state. No exactly-once claim.
- **Hard deletion:** not approved as a feature/API. DSD-008's conditions for any hypothetical future deletion remain documented separately. This review introduces no hard-delete action. Any future authorized deletion would need a fence against regeneration, dispatch, worker writes, and realtime publication, plus retry-safe cleanup.

## Operational requirements to validate

- **Topology/configuration:** confirm Atlas tier/topology, MongoDB version/FCV, nodes, storage, concerns, transaction lifetime, sharding, and key placement. For the proposed short transaction, keep below Atlas default 60 seconds; do not raise lifetime as a substitute for short work.
- **Monitoring:** track transaction attempts/commits/aborts, transient write conflicts, unknown commit results, transaction age/current open/inactive, latency, primary stepdowns, replication lag, pool saturation, index build state, and outbox oldest-pending age. Atlas metrics/alerts are tier-dependent; Free/Flex have limited metrics and some transaction serverStatus fields are unavailable.
- **Retry/backoff:** use driver callback retry for transient transaction errors and commit retry for unknown commit result; add bounded outer application retries for explicit duplicate/active-index race resolution. Keep backoff jittered and respect request deadlines. Do not retry permanent validation/permission/key-fingerprint conflicts.
- **Connection pools:** use one long-lived MongoClient/Mongoose connection per API/worker process, not per request. Size aggregate API + worker pools against Atlas per-node/mongos limits, keep headroom, and monitor wait queues/timeouts. Transactions should be short and sequential to avoid pinning sessions/connections unnecessarily.
- **Mongoose:** pin a version compatible with the chosen transaction API. Explicitly pass the session to every model/repository operation unless Mongoose AsyncLocalStorage is enabled and verified. Never parallelize transaction calls; nested transaction helpers need review because they may start independent sessions.
- **Key secrets:** define managed-secret rotation rollout and an owner-approved retention margin after the latest record expiry. Ensure all live app instances have one write version and can read every still-retained version.
- **Backups/restore:** DSD-008 backup and restore conditions remain open. Restored idempotency/outbox records may replay work; follow restore validation and deletion replay/tenant-isolation requirements before traffic or jobs resume. Do not infer that transaction validation closes backup questions.

## Remaining technical / owner decisions

1. Select Atlas tier/edition and replica-set topology. The current docs do not confirm a deployed cluster; M10+ Dedicated is a capability recommendation, not an approved selection.
2. Confirm whether the MVP remains an unsharded replica set. If sharding is later selected, approve shard keys that prefix all required unique indexes.
3. Confirm transaction read/write concerns, timeouts, and transaction lifetime configuration after the chosen tier is known.
4. Validate transaction support and Mongoose session propagation against pinned driver/Mongoose versions and an actual target cluster; no such verification occurred in this review.
5. Specify quota counter collection/window schema and prove actor/workspace + issue quotas are atomically consumed without lost updates or boundary bypass.
6. Define the approved old-secret retention margin and key rotation observability/runbook.
7. Decide pending-generation behavior when archive commits after regeneration but before/during dispatch/worker execution.
8. Resolve DSD-008 backup/restore and other retention conditions separately; hard deletion remains unapproved.

## Sources used

Platform capability sources were reviewed on 2026-12-20. They establish MongoDB product behavior only, not BugTrack's live deployment configuration.

- [MongoDB Atlas Manage Clusters](https://www.mongodb.com/docs/atlas/manage-clusters/) — tier/topology facts: M10/M20 replica-set-only, M30+ supports replica set or sharded, M30+ production recommendation.
- [MongoDB Transactions](https://www.mongodb.com/docs/manual/core/transactions/) — atomicity, transaction concerns, sessions, topology, write concerns, sharded transaction details.
- [MongoDB Transaction Production Considerations](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/) — multi-node replica set requirement, lifetime default/abort, write conflicts and cache/lock concerns.
- [Atlas Configure Additional Settings](https://www.mongodb.com/docs/atlas/cluster-additional-settings/) — Atlas transaction lifetime default 60 seconds and settings availability caveats.
- [Node.js Driver Transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/) — transaction callback retry behavior and error classes.
- [Mongoose Transactions](https://mongoosejs.com/docs/transactions.html) — explicit session propagation, Mongoose 8.4 AsyncLocalStorage option, no parallel transaction operations.
- [MongoDB Partial Indexes](https://www.mongodb.com/docs/manual/core/index-partial/) and [Unique Indexes](https://www.mongodb.com/docs/manual/core/index-unique/) — partial unique semantics and constraints.
- [Maintain Uniqueness in Sharded Clusters](https://www.mongodb.com/docs/manual/tutorial/maintain-uniqueness-in-sharded-clusters/) — shard-key prefix requirement for cluster-wide uniqueness.
- [MongoDB TTL Indexes](https://www.mongodb.com/docs/manual/core/index-ttl/) — single-field TTL and delayed asynchronous deletion.
- [Atlas Index Management](https://www.mongodb.com/docs/atlas/atlas-ui/indexes/) and [Index Builds on Populated Collections](https://www.mongodb.com/docs/manual/core/index-creation/) — write amplification, build impacts, and operational risks.
- [Atlas Resilient Application Guidance](https://www.mongodb.com/docs/atlas/resilient-application/) — majority write concern recommendation and read/write concern configuration.
