# BugTrack — Vibe-Coding Project Blueprint

**Status:** Pre-development documentation pack. No application code has been started.

This repository blueprint is the source of truth for product scope, architecture, design handoff, implementation rules, quality gates, and project progress.

## Selected decisions
- Separate frontend and backend.
- pnpm monorepo.
- Next.js + TypeScript frontend.
- Node.js + Express + TypeScript backend.
- MongoDB Atlas + Mongoose.
- Email/password authentication with opaque server-side sessions.
- Socket.io for real-time collaboration.
- Redis + BullMQ for caching and background jobs.
- AWS S3 for private file storage.
- OpenAI API for AI-assisted issue categorization.
- Vercel frontend; AWS-hosted persistent API and worker; MongoDB Atlas database.
- MVP-first delivery.

## Before coding
1. Read `AGENTS.md`.
2. Read `project-docs/01-product/PROJECT_OVERVIEW.md` and `PRD.md`.
3. Read the architecture documents relevant to the task.
4. Complete the Stitch design handoff using `project-docs/03-design/`.
5. Break the work into tasks in `project-docs/07-project-control/TASK_TRACKER.md`.
6. Do not create application code until the owner explicitly approves the start of implementation.

## Documentation map
- `project-docs/01-product/`: product requirements and user workflows.
- `project-docs/02-architecture/`: technical design and contracts.
- `project-docs/03-design/`: Stitch handoff and UI rules.
- `project-docs/04-development/`: engineering process and completion rules.
- `project-docs/05-quality/`: tests, acceptance criteria and security.
- `project-docs/06-deployment/`: deployment and operations.
- `project-docs/07-project-control/`: status, tasks, decisions and continuity.

When a decision changes, update the relevant specification and `DECISION_LOG.md`. Do not silently diverge from this blueprint.
