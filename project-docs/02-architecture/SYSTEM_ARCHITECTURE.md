# System Architecture

## Architecture style
Separate Next.js frontend and Express backend in one pnpm monorepo. Backend is a modular monolith. API and worker are separate deployable processes from the same backend codebase.

## Runtime components
- `apps/web`: Next.js App Router, React, TypeScript.
- `apps/api`: Express REST API and Socket.io server.
- `apps/worker`: background worker entry point or worker process within backend app.
- `packages/shared-types`: shared transport/domain types.
- `packages/validators`: shared Zod request schemas where browser/server compatibility is appropriate.
- `packages/config`: shared tooling configuration.

## External services
- MongoDB Atlas: durable application data.
- Redis: BullMQ queues, cache, and Socket.io adapter coordination.
- AWS S3: private attachments.
- OpenAI API: AI suggestions.
- Email provider: verification, invitations, password reset.
- Vercel: frontend hosting.
- AWS ECS Fargate: persistent API and worker processes; ALB for HTTP and WebSocket routing.
- CloudWatch: logs and alarms; ECR for images; Secrets Manager for secrets.

## Request flow
Browser → Vercel-hosted Next.js → HTTPS API on AWS → validation → authentication → authorization → service → repository/Mongoose → MongoDB. After durable writes, publish events and enqueue asynchronous jobs as appropriate.

## Real-time flow
Browser Socket.io client → persistent Socket.io server on AWS → session validation → authorized room membership → event publisher/Redis adapter → connected authorized clients.

## Background jobs
API writes durable state first, then enqueues retry-safe jobs where the deployment has the required provider. Worker processes email, notifications, and file verification; AI categorization runs only when an approved provider is enabled. Under DSD-018's $0 demo configuration, no AI job/outbox/PENDING suggestion is created. Business state must not exist only in Redis. The no-cost queue/worker alternatives are documented in `ZERO_COST_QUEUE_WORKER_EVALUATION.md`; none is approved.

### AI categorization (DPLAN-021)
Issue creation validates and persists before optional categorization is enqueued. Proposed design records initial suggestion generation and outbox item with durable issue state; dispatcher enqueues after commit. MongoDB is the source of truth. Worker retries reuse a generation and never applies category. DSD-009 approves explicit user-triggered regeneration on Issue Detail: PENDING/AVAILABLE block; ACCEPTED/DISMISSED/FAILED permit. Archived issues are read-only for AI categorization; handling a job already pending at archive time remains to be technically defined. Issue Detail receives realtime invalidation and refetches persisted state. Accept, dismiss, and regenerate use issue-edit permission and conditional transitions. DSD-010 conditionally approves API/idempotency/quota contracts subject to technical validation. DSD-008 conditionally approves retention periods; hard-delete cascades and backup/S3/restore controls remain pending in `RETENTION_AND_DELETION_PROPOSAL.md`. Other transaction and recovery details remain open in `AI_CATEGORIZATION_FLOW.md`.

### Idempotent regeneration durability target (DPLAN-021; DSD-011 conditional approval, database feasibility open)
Use a scoped keyed digest and request fingerprint to identify retries. One database transaction is proposed to persist the generation, idempotency response snapshot, quota consumption, and outbox intent. A scoped unique index arbitrates concurrent same-key calls. The system aims to create one logical regeneration operation and replay its stored 202; it does not provide exactly-once queue delivery. The outbox dispatcher and worker must tolerate duplicate delivery, with persisted suggestion state as truth. See `API_SPECIFICATION.md` and `DATABASE_SCHEMA.md` for the concrete proposal and failure matrix.

MongoDB documentation supports this transaction shape only on a multi-node replica set or sharded cluster, not a standalone. Atlas tier/topology is not recorded as selected. Sharding is unnecessary for this contract; if selected later, shard-key prefix rules affect all unique constraints. Transaction concerns, limits, Mongoose session propagation, retry behavior, and operational monitoring are recorded in `MONGODB_TRANSACTION_INDEX_FEASIBILITY.md`. Platform capability is verified; deployment feasibility is not.

### Retention, deletion and backup proposals
Issue/project/workspace hard deletion is not currently specified as a product/API behavior. DSD-008 approves retention periods and requires fenced, resumable, observable, retry-safe cascades for any future deletion. Proposed cascade details, audit retention, backup validation, S3 cleanup and restore controls are documented in `RETENTION_AND_DELETION_PROPOSAL.md` and remain pending review. Existing archive operations must not be treated as hard deletion.

## Deployment constraint
Do not deploy a persistent Socket.io server as a normal Vercel serverless function. The API/Socket.io service requires a persistent runtime.

## Domain recommendation
- `app.<domain>`: frontend.
- `api.<domain>`: API and Socket.io.
These are sibling subdomains and can be same-site, but credentialed CORS, cookie domain/path, Secure/SameSite settings, and CSRF defenses still require explicit configuration and testing.

## Failure behavior
- AI outage must not block issue creation.
- Email outage must not roll back a successfully created issue or membership; job retry and visible status are required.
- Redis/queue outage should fail safely for queue-dependent operations and be observable; do not silently lose critical work. The $0 queue/worker arrangement is under documentation review only.
- MongoDB outage must not return false success.
- Socket disconnect must not lose durable updates; reconnect and refetch authoritative state.
