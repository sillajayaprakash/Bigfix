# User Roles and Permissions

## Roles
- `ADMIN`: workspace administration, membership, settings, and all project operations.
- `PROJECT_MANAGER`: project administration, triage, assignment, and issue management.
- `DEVELOPER`: view permitted projects, create/update issues, comment, and move permitted workflow states.
- `QA`: create/report issues, comment, and validate/reopen fixes.
- `VIEWER`: read-only access to explicitly permitted workspace/project data.

## Baseline permission matrix
| Capability | Admin | Project Manager | Developer | QA | Viewer |
|---|---:|---:|---:|---:|---:|
| View permitted projects/issues | Yes | Yes | Yes | Yes | Yes |
| Create project | Yes | Yes | No | No | No |
| Edit project settings | Yes | Yes | No | No | No |
| Create issue | Yes | Yes | Yes | Yes | No |
| Edit issue | Yes | Yes | Yes | Yes | No |
| Assign issue | Yes | Yes | Yes (policy-limited) | No | No |
| Change status | Yes | Yes | Yes | Yes | No |
| Comment | Yes | Yes | Yes | Yes | No |
| Manage workspace members | Yes | No | No | No | No |
| Manage workspace settings | Yes | No | No | No | No |

## Rules
- Membership is unique per `(workspaceId, userId)`.
- Roles are scoped to a workspace; do not assume a global role.
- For the implemented Phase 3 workspace/project slice, membership grants project read access; `ADMIN` and `PROJECT_MANAGER` can create, edit, and archive projects; only `ADMIN` can update workspace settings. `DEVELOPER`, `QA`, and `VIEWER` are read-only for workspace/project operations. Issue permissions above describe the later issue feature and are not implemented by this slice.
- Workspace and project access is membership-based. `ownerId`/`createdBy` are provenance fields, not permission grants. Non-members receive `404` for both missing and existing workspace/project IDs.
- Invitations and member-management endpoints are not implemented; a newly created workspace has only its creator's initial `ADMIN` membership.
- Project access must be checked in addition to workspace membership if project-level visibility is introduced.
- Backend authorization is authoritative. Hiding a frontend button is not authorization.
- Deny by default.
- Never trust a client-supplied workspace, project, actor, or role value without server-side verification.
- Record privileged membership and role changes in an audit/activity record.
- Exact permissions must be encoded in a centralized policy module and covered by tests.
