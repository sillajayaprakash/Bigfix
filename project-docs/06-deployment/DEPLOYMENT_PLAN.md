# Deployment Plan

## Target topology
- Vercel: Next.js frontend.
- AWS ECS Fargate behind an Application Load Balancer: Express REST API + Socket.io.
- Separate ECS worker service/process: BullMQ jobs.
- MongoDB Atlas: application database.
- Managed Redis (for example AWS ElastiCache): queues, cache, Socket.io adapter.
- S3: private attachments.
- ECR: container images.
- Secrets Manager: production secrets.
- CloudWatch: logs, metrics, alarms.

## Environments
- Development
- Staging
- Production

Each environment must have isolated secrets and data resources.

## Domain layout
- `app.<domain>` for web.
- `api.<domain>` for API and Socket.io.

## Deployment gates
- CI checks pass.
- Database migrations/index changes reviewed.
- Environment variables validated.
- Health/readiness endpoints work.
- CORS/cookie/CSRF settings verified.
- Socket.io handshake and reconnect tested.
- S3 private access tested.
- Smoke tests pass after deploy.
- Rollback strategy documented.

## Operational note
Persistent Socket.io connections require a persistent backend runtime; do not place the Socket.io server in a normal Vercel serverless function.
