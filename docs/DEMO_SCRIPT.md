# BugTrack Local Demo Script

1. **Start local services:**
   - `corepack pnpm db:start` (MongoDB 9.0.9 single-node replica set on `127.0.0.1:27018`)
   - `corepack pnpm mailpit:start` (Mailpit SMTP on `127.0.0.1:1025`, UI on `http://127.0.0.1:8025`)
   - `corepack pnpm dev` (Web on `http://127.0.0.1:3000`, API on `http://127.0.0.1:4000`)
2. **Auth & Email Verification:** Register a user, open Mailpit, click the verification link, and sign in.
3. **Workspaces & Projects:** Create a workspace and a project (e.g. `WEB`).
4. **Issues & Kanban:** Create issues with a manual category, move them across `OPEN`, `IN_PROGRESS`, `IN_REVIEW`, `DONE` on the Kanban board, and view Dashboard summary counts.
5. **Invitations & Collaboration:** Invite a second account, accept from Inbox, post comments with `@mentions`, and watch live Socket.IO updates + the Notification Bell.
6. **Attachments:** Upload a PNG/PDF/text file, download it, and delete it.
7. **Account Settings & Forgot Password:** Update profile, change password, test "Forgot password?" via Mailpit (`#reset=<token>`), and test account deactivation/anonymization.
