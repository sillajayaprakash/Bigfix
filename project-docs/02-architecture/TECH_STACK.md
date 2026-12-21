# Approved Technology Stack

| Area | Technology | Notes |
|---|---|---|
| Frontend | Next.js, React, TypeScript | App Router |
| Styling | Tailwind CSS | Token-driven |
| UI primitives | shadcn/ui | Accessible components; customize consistently |
| Server state | TanStack Query | API cache and invalidation |
| Client UI state | Zustand + React state | Do not duplicate server cache |
| Forms | React Hook Form + Zod | Client usability validation |
| Backend | Node.js + Express + TypeScript | Modular monolith |
| ODM | Mongoose | MongoDB models and indexes |
| Database | MongoDB Atlas | Durable source of truth |
| Sessions | Opaque random tokens + server-side session records | Store token hashes |
| Password hashing | Argon2id | Tuned for deployment environment |
| Real-time | Socket.io | Persistent AWS service |
| Cache/queue | Redis + BullMQ | Retry-safe workers |
| File storage | AWS S3 | Private bucket and presigned URLs |
| AI | OpenAI API | Server-side asynchronous jobs |
| Validation | Zod | API boundary validation |
| Testing | Vitest, Supertest, Playwright | Unit, API, E2E |
| API docs | OpenAPI/Swagger | Contract documentation |
| Containers | Docker | Reproducible services |
| CI/CD | GitHub Actions | Checks and deployment pipeline |
| Frontend hosting | Vercel | Next.js |
| Backend hosting | AWS ECS Fargate + ALB | API/Socket.io and worker |
| Observability | CloudWatch | Logs, metrics, alarms |

Do not add a new framework, database, queue, state library, or deployment platform without an approved decision.

**DSD-020 conditional queue baseline:** MongoDB-backed durable job/outbox polling on Atlas Free conditionally replaces Redis/BullMQ for job transport in the $0 demo. Worker may run inside the API process. Redis cache and cross-instance coordination uses remain undecided. DSD-020 does not approve hosting, email provider, resource creation, or implementation; see `ZERO_COST_QUEUE_WORKER_EVALUATION.md` for the proposed operational contract and email research. `PHASE_1_LOCAL_AUTH_PLAN.md` scopes proposed local authentication work and remains documentation only.
