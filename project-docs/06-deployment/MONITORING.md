# Monitoring and Operations

## Logs
Use structured logs with timestamp, level, service, environment, request ID, and safe contextual IDs. Never log passwords, raw session tokens, API keys, or unnecessary sensitive issue content.

## Metrics
- API request count, latency, error rate.
- MongoDB connection/operation health.
- Redis connectivity and queue depth.
- BullMQ completed/failed/stalled jobs.
- Socket connections and disconnects.
- S3 upload failures.
- OpenAI latency, failures, and usage.
- ECS CPU/memory and task restarts.

## Alerts
Alert on sustained API errors/latency, database unavailability, queue backlog, repeated worker failures, storage failures, and unusual authentication traffic.

## Health endpoints
Define liveness and readiness endpoints. Readiness should reflect required dependencies without causing health-check storms.

## Recovery
Document backup schedules, restore tests, secret rotation, incident response, and rollback steps before production launch.
