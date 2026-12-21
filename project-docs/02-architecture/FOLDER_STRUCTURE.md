# Target Monorepo Structure

This is the intended structure, not a command to scaffold it before owner approval.

```text
bugtrack/
├── apps/
│   ├── web/                  # Next.js frontend
│   │   ├── src/app/
│   │   ├── src/components/
│   │   ├── src/features/
│   │   ├── src/hooks/
│   │   ├── src/lib/
│   │   └── src/store/
│   ├── api/                  # Express API + Socket.io
│   │   └── src/
│   │       ├── config/
│   │       ├── modules/
│   │       ├── middleware/
│   │       ├── sockets/
│   │       ├── services/
│   │       ├── repositories/
│   │       └── server.ts
│   └── worker/               # BullMQ worker process
├── packages/
│   ├── shared-types/
│   ├── validators/
│   └── config/
├── project-docs/
├── infrastructure/
│   ├── docker/
│   ├── aws/
│   └── deployment/
├── .github/
│   └── workflows/
├── AGENTS.md
├── CLAUDE.md
├── GEMINI.md
├── README.md
├── pnpm-workspace.yaml
└── package.json
```

Backend feature modules should group model, routes, controller, service, repository, validation, types, and tests. Keep modules cohesive; do not create one giant controller or service.
