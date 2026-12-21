# Socket.io Event Contract

## Connection
- Socket connects to persistent AWS-hosted API service.
- Authenticate handshake using the secure session cookie.
- Validate session and user status on connection.
- Join rooms only after server-side membership/resource authorization.
- Never let the client join arbitrary workspace/project/issue rooms.

## Room naming
- `user:{userId}`
- `workspace:{workspaceId}`
- `project:{projectId}`
- `issue:{issueId}`

## Server-to-client events
- `issue:created`
- `issue:updated`
- `issue:status_changed`
- `issue:assigned`
- `comment:created`
- `activity:created`
- `notification:new`
- `ai_suggestion:invalidated` *(proposed DPLAN-021 event; payload contract pending approval)*

Presence events are optional and should not delay MVP issue workflows.

## Event envelope
```json
{
  "eventId": "unique-event-id",
  "type": "issue:status_changed",
  "occurredAt": "ISO-8601 timestamp",
  "workspaceId": "workspace-id",
  "projectId": "project-id",
  "resourceId": "issue-id",
  "data": {}
}
```

## Reliability and security
- Persist business mutation and activity before emitting.
- Use event IDs for client deduplication.
- Do not broadcast private issue data to broad rooms unless every room member is authorized.
- On reconnect, refetch authoritative data; Socket events are not the durable record.
- Use Socket.io Redis adapter when multiple API instances are deployed.
- Test cross-workspace event isolation.

## AI suggestion invalidation (DPLAN-021)
Issue Detail reads persisted state on entry and refetches after reconnect. Owner-approved delivery direction is realtime invalidation followed by refetch. **Proposed event:** `ai_suggestion:invalidated`, using the standard event envelope, `resourceId` as issue ID, and `data` `{ suggestionId, generation, suggestionRevision }`. Increment `suggestionRevision` on every durable lifecycle transition; clients do not compare payload state, they invalidate and refetch. Emit after pending/available/failed/accepted/dismissed transitions. Event carries no category, prompt, model output, or raw failure details and is not source of truth.

Server derives workspace/project from the persisted issue and emits only to the authorized `issue:{issueId}` room. Room joins require authenticated session and issue-read/project-workspace access; each API refetch independently checks tenant scope. Never trust client room joins or event identifiers. Event naming and revision field remain technical proposals requiring final approval. Reconnect always refetches issue and suggestion records.

**API reliability alignment (DSD-010 conditional approval; technical validation open):** invalidation follows a committed suggestion lifecycle transition. Clients then refetch `GET /issues/:issueId/ai-suggestions`; they must not infer action success or overwrite category from event payload. Concurrent accept/dismiss or regeneration outcomes are resolved from persisted state via API/refetch. Event delivery is not a substitute for idempotency or durable outbox behavior. No raw AI output or provider errors are broadcast.
