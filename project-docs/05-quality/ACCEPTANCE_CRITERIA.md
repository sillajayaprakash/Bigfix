# MVP Acceptance Criteria

## Authentication
- User can register with valid data.
- Duplicate normalized email is rejected safely.
- Password is securely hashed.
- Login creates a server-side session and secure cookie.
- Logout revokes session.
- Expired/revoked sessions cannot access protected APIs.

## Workspace
- User can create a workspace and becomes admin.
- Membership is unique.
- Invitation token is expiring and stored hashed.
- Only authorized admins can manage members.
- Cross-workspace access is denied.

## Projects
- Authorized users can create and view projects.
- Project key is unique within workspace.
- Unauthorized project mutations are rejected.

## Issues
- Authorized users can create issues.
- Issue key is unique under concurrent creation.
- Reporter is derived from authenticated user.
- Assignee must be eligible in the workspace/project.
- Status transitions are validated server-side.
- Search/filter/sort/pagination return correct persisted results.
- Important changes create activity records.

## Collaboration
- Comments persist and display after reload.
- Notifications are scoped to recipients.
- Socket events reach only authorized rooms.
- Reconnect restores current server state.

## Attachments
- Only allowed file types and sizes are accepted.
- S3 bucket remains private.
- Download URL is issued only after authorization.
- Attachment metadata references verified object.

## AI
- Issue persists even if AI is unavailable.
- AI response is schema-validated.
- AI suggestions are distinguishable from user-set fields.
- Retry/failure states are observable.

## Dashboard
- Counts and charts derive from database aggregates.
- Empty state is correct for a new workspace.
- No hardcoded demo values in production.
