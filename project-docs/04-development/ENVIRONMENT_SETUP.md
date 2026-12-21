# Environment Setup Plan

This document defines setup requirements; it does not create infrastructure.

## Local prerequisites
- Supported Node.js LTS version (pin exact version during repository setup).
- pnpm (pin exact version using packageManager).
- Git.
- Docker Desktop or compatible Docker runtime.
- MongoDB Atlas development database or approved local MongoDB option.
- Redis for BullMQ and local integration.
- AWS development account/bucket only when attachment phase begins.
- OpenAI API key only when AI phase begins.

## Environment separation
- local development
- automated test
- staging
- production

Use distinct database names, buckets, Redis instances/namespaces, credentials, and secrets. Never use production data in local/test environments.

## Configuration
- Validate required environment variables at process startup.
- Maintain `.env.example` with names and safe placeholders only.
- Keep secrets in local untracked `.env` files or a secret manager.
- Never print secret values in logs.
