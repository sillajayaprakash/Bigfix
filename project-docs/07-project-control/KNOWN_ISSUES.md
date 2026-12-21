# Known Issues and Open Questions

No application defects exist yet because implementation has not started.

## Decisions/details to confirm before implementation
- **DSD-014/DSD-017 zero-cost demo deployment:** $0/month for development and production, including compute, storage, backups, and data transfer; no paid services, paid overages, or time-limited credits. DSD-013's M10 baseline is superseded on cost; Flex is excluded. DSD-016 conditionally approves Atlas Free as the database design baseline, subject to all DSD-015 conditions. Transaction/index feasibility remains unverified. Atlas Free version and FCV are managed by Atlas; the owner cannot pin 8.0/FCV 8.0. Free currently runs MongoDB 8.0 and Atlas may upgrade it. DSD-017 retains Mongoose 9.13.6 and driver 7.9.1+ within 7.9.x as conditional candidates. Before implementation, recheck security advisories/latest patched versions, current Atlas Free server version, and Node 24 compatibility; any newer required fix outside the approved ranges needs a new owner decision. Exact dependency resolution and BugTrack runtime behavior remain unverified. DSD-015 classifies the deployment as demo/portfolio only, with no production availability/RPO/RTO guarantees and non-sensitive demo data. Free local `mongodump` export/restore is a proposal only and must not be run without separate authorization; the brief records Atlas Free tool restrictions, write-quiescence concern, local protection, and restore outline. Full security, authentication, and workspace isolation remain required. No cluster creation or implementation is authorized.
- **Cloud stack conflicts:** AWS ECS/Fargate and ALB, AWS ElastiCache, AWS S3 attachment storage, and OpenAI API use conflict with $0. Do not remove or replace these choices without owner approval. Temporary AWS credits and introductory free offers are excluded by DSD-014. Review the detailed vendor evidence and options in `../02-architecture/MONGODB_DEPLOYMENT_DECISION_BRIEF.md`.
- **DSD-018 AI provider deferred in the $0 demo:** Paid OpenAI execution is deferred until an owner-approved no-cost provider exists; AI categorization remains an MVP requirement and earlier DSD-002..DSD-011 behavior stays in force. Manual category selection/editing must fully work without AI. Issue Detail must show the deployment-level unavailable notice, no sample suggestion or AI actions, and no AI job/outbox/quota/PENDING record may be created while no provider is enabled. No replacement provider is approved.
- **DSD-020 queue/worker design:** MongoDB-backed durable job/outbox polling on Atlas Free is conditionally approved for job transport only; worker may run inside the API process. Hosting, other Redis uses, Socket.IO adapter, and email provider remain undecided. Lease/fencing, five-attempt retry/backoff, terminal failure, duplicate-safety, modest configurable polling and pre-send expiry checks are documented as proposed contract details, not technically validated. Do not claim exactly-once external email delivery. See `../02-architecture/ZERO_COST_QUEUE_WORKER_EVALUATION.md`.
- **Phase 1 local auth:** Implementation, local MongoDB 9.0.9 isolated single-node replica-set topology, and the 30-minute idle / 7-day absolute session policy are owner-approved in DSD-021. The installed MongoDB service is a separate standalone on 127.0.0.1:27017; BugTrack must use its own data directory and replica-set port. pnpm 12.30.1 is enabled via Corepack. Mailpit is not installed and its installation is deferred; email-capture end-to-end checks remain blocked until it is available. Do not use hosted email; Render Free blocks SMTP 25/465/587 and no external provider/domain is approved.
- Final domain name and DNS ownership.
- AWS region and cost budget.
- Email delivery provider.
- Exact Node.js and pnpm versions.
- Final session duration and remember-me policy.
- Whether project visibility is workspace-wide or project-specific.
- Exact status transition matrix and who can perform each transition.
- Attachment retention, malware scanning, and deletion policy.
- Whether Redis is AWS ElastiCache from the first deployed environment.
- Final OpenAI model, usage budget, and data handling policy.

Do not guess these values. Resolve and record decisions before the affected feature is implemented.
