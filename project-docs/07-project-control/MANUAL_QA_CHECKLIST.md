# BugTrack — Manual Browser QA Checklist

**Target:** Local `$0` Demo (`127.0.0.1:3000` Web, `127.0.0.1:4000` API, MongoDB `27018`, Mailpit `1025`/`8025`)  
**Execution rule:** Leave `Actual Result` and `Pass/Fail` blank until executed in a live browser.

---

## 1. Environment Preparation

### Local Services & Startup
1. **MongoDB replica set (`127.0.0.1:27018`)**:
   ```powershell
   corepack pnpm db:start
   ```
   *(Preserves any existing standalone MongoDB on port `27017`.)*
2. **Mailpit (`127.0.0.1:1025` SMTP, `127.0.0.1:8025` Web UI)**:
   ```powershell
   corepack pnpm mailpit:start
   ```
3. **Web + API dev servers**:
   ```powershell
   corepack pnpm dev
   ```

### Required Environment Variables (Placeholders)
- **API (`apps/api/.env`)**:
  - `MONGODB_URI=mongodb://127.0.0.1:27018/bugtrack?replicaSet=rs0`
  - `AUTH_TOKEN_ENCRYPTION_KEY=<64-hex-chars>`
  - `SMTP_HOST=127.0.0.1`
  - `SMTP_PORT=1025`
  - `APP_ORIGIN=http://127.0.0.1:3000`
  - `CORS_ORIGIN=http://127.0.0.1:3000`
  - Optional AI fallback test: `OPENAI_API_KEY=<key>` and `OPENAI_MODEL=<model>`
- **Web (`apps/web/.env.local`)**:
  - `NEXT_PUBLIC_API_ORIGIN=http://127.0.0.1:4000`

### Test Accounts & Workspace Setup (Placeholders)
- **User A (Admin)**: `<admin-email>` / `<password-12-plus-chars>`
- **User B (Developer / Member)**: `<dev-email>` / `<password-12-plus-chars>`
- **User C (Viewer)**: `<viewer-email>` / `<password-12-plus-chars>`
- **Workspace**: `<Workspace Name>` with at least 1 active project (`<PROJ>`) and 1 archived project (`<ARCH>`).

---

## 2. Execution Order

1. **Environment Smoke Test** (`QA-SMK-*`)
2. **P0 Critical Flows** (`QA-P0-*`) — Auth, RBAC/404 isolation, Core Issues, Attachments, Account Deletion
3. **P1 Functional Coverage** (`QA-P1-*`) — Collaboration, Inbox/My Issues, Releases, Duplicates, Keyword Hints, Repro Drafts, Dashboard
4. **P2 Polish & Edge Cases** (`QA-P2-*`) — Responsive widths (360/768/1024/1440px), keyboard navigation, empty/error states, reconnects
5. **Final Regression Pass** — Re-verify top-bar bell, profile menu, and `+ Create Issue` modal after all flows

---

## 3. Environment Smoke Test

| ID | Preconditions | Browser Actions | Expected Result | Priority | Special Setup | Actual Result | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-SMK-01` | MongoDB, Mailpit, and `pnpm dev` running | Open `http://127.0.0.1:3000` | Signed-out auth screen renders cleanly with no console/network errors | P0 | None | Confirmed | PASS |
| `QA-SMK-02` | Mailpit running | Open `http://127.0.0.1:8025` | Mailpit inbox loads | P0 | Mailpit | Confirmed | PASS |

---

## 4. P0 Critical Flows

| ID | Preconditions | Browser Actions | Expected Result | Priority | Special Setup | Actual Result | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-P0-01` | Signed out | Register `<admin-email>` with `<password-12-plus-chars>`; check Mailpit; click verification link | Verification email arrives; `#verify=` fragment is stripped from URL bar; account is verified | P0 | Mailpit | Manually confirmed | PASS |
| `QA-P0-02` | Verified User A | Sign in; refresh page; click profile card -> **Sign out** | Session persists on refresh; Sign out clears session and returns to login | P0 | None | Manually confirmed | PASS |
| `QA-P0-03` | Verified User A | Click **Forgot password?**, submit `<admin-email>`, open Mailpit `#reset=` link, set new password, sign in | Neutral confirmation shown; `#reset=` stripped from URL; old password fails; new password signs in | P0 | Mailpit | Manually confirmed | PASS |
| `QA-P0-04` | Signed in as User A | Create workspace `<Workspace Name>` and project `<PROJ>` | Workspace appears with `Admin` badge next to workspace name; project `<PROJ>` is listed | P0 | None | Manually confirmed | PASS |
| `QA-P0-05` | User A in `<Workspace Name>` | Invite User B (`DEVELOPER`) and User C (`VIEWER`); User B & C accept via **Invitations** | Members list shows all 3 users with correct roles; pending invitation badge decrements | P0 | Multi-user, Mailpit | Manually confirmed | PASS |
| `QA-P0-06` | Signed in as User C (`VIEWER`) | Inspect sidebar, top bar, Issues, and Releases | `+ Create Issue`, `+ New Release`, edit/archive, and invite controls are hidden | P0 | Multi-user | Manually confirmed | PASS |
| `QA-P0-07` | Signed in as User B (`DEVELOPER`) | Click top-bar **+ Create Issue**; fill Title, Description, Priority (`HIGH`), Category, Assignee; submit | Modal closes; issue appears in List and Kanban with `PROJ-1` key | P0 | None | Manually confirmed (Kanban responsive fix in 391b286) | PASS |
| `QA-P0-08` | Issue `PROJ-1` exists | Open `PROJ-1`, upload valid PNG/TXT, download it, then try uploading invalid executable/spoofed file | Valid file uploads and downloads via Blob; invalid file is rejected with validation error | P0 | None | Manually confirmed | PASS |
| `QA-P0-09` | User A is sole `ADMIN` of `<Workspace Name>` | Open profile card -> **Account settings** -> attempt **Delete account** | Blocked with `409` message requiring another `ADMIN` to be promoted first | P0 | None | Manually confirmed | PASS |
| `QA-P0-10` | User B promoted to `ADMIN` | User A deletes account; User B views User A's old comments/issues | User A is signed out and cannot log in; User A's comments render as `"Deleted user"` | P0 | Multi-user | Manually confirmed | PASS |

---

## 5. P1 Functional Coverage

| ID | Preconditions | Browser Actions | Expected Result | Priority | Special Setup | Actual Result | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-P1-01` | User A & B in `<Workspace Name>` | User A comments on `PROJ-1` with `@<user-b>` | User B receives realtime notification in top-bar bell (unread badge increments) and Inbox | P1 | Multi-user | Manually confirmed | PASS |
| `QA-P1-02` | User B has unread notification | Click top-bar bell -> mark read / mark all read; press `Escape` or click outside | Unread badge updates; panel closes on `Escape` and outside click | P1 | None | Manually confirmed | PASS |
| `QA-P1-03` | Issues assigned to User B | Open **My Issues** and **Inbox** | My Issues shows only issues assigned to User B; Inbox combines notifications and invitations | P1 | None | Manually confirmed | PASS |
| `QA-P1-04` | User A (`ADMIN`) | Open **Releases**, create `v1.0.0` (`DRAFT`), link `PROJ-1`, mark `RELEASED`, try editing version | `PROJ-1` shows `Fixed in v1.0.0` + activity entry; `RELEASED` version cannot be edited | P1 | None | Manually confirmed | PASS |
| `QA-P1-05` | `PROJ-1` exists | Open **+ Create Issue**, type matching title/description | **Possible duplicates** shows up to 5 same-project matches without blocking creation | P1 | None | Manually confirmed | PASS |
| `QA-P1-06` | Creating an issue | Type `"login session cookie"` in Title | Keyword rule suggests `AUTHENTICATION` labeled `"Suggested by keyword rules"`; category still requires selection | P1 | None | Manually confirmed (supported categories work; doc-specific suggestions not implemented; `OTHER` works manually) | PASS |
| `QA-P1-07` | Creating or editing an issue | Click **Generate repro steps** (without `OPENAI_API_KEY`, and optionally with it) | Editable draft appears labeled with source (free rules vs OpenAI); never auto-saves; prompts before overwriting | P1 | Optional `OPENAI_API_KEY` | Manually confirmed | PASS |
| `QA-P1-08` | Issues exist | Open project **Dashboard** (`7`/`14`/`30` days) and **All Issues** search | Stat cards, activity bars, and workspace-scoped search render accurate counts | P1 | None | Manually confirmed | PASS |
| `QA-P1-09` | User A in **Account settings** | Change password; change email and confirm via Mailpit | Password change keeps current session active and revokes other sessions; email change notifies old address | P1 | Mailpit | Manually confirmed | PASS |

---

## 6. P2 Polish, Edge Cases & Responsive QA

| ID | Preconditions | Browser Actions | Expected Result | Priority | Special Setup | Actual Result | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `QA-P2-01` | Signed in | Resize viewport to **360px** (mobile) | Sidebar collapses to menu drawer (closes on item select or `Escape`); no page-level horizontal scroll; top-bar bell at far right; bell panel stays on screen | P2 | None | Manually confirmed | PASS |
| `QA-P2-02` | Signed in | Resize viewport to **768px**, **1024px**, **1440px** | Tables switch to cards on phones; Kanban scrolls horizontally inside board only; Issue Detail stacks to 1 column on phones | P2 | None | Manually confirmed | PASS |
| `QA-P2-03` | Signed in | Navigate sidebar, top-bar bell, profile card upward menu, and `+ Create Issue` modal using `Tab`, `Enter`, `Escape` | Focus ring is always visible; `Escape` closes bell, profile menu, and empty modal (or prompts if dirty) | P2 | None | Manually confirmed | PASS |
| `QA-P2-04` | Signed-in user with 0 workspaces | Open **Invitations** and **Account settings**; check **Projects** and **Members** | Invitations and Account settings work; Projects and Members show clean empty states | P2 | New user | Manually confirmed | PASS |
| `QA-P2-05` | Network/API temporarily stopped | Trigger an action or wait for Socket.IO disconnect, then restore API | Error banner displays cleanly without crashing; Socket.IO reconnects and refetches | P2 | None | Manually confirmed | PASS |

---

## 7. Known Limitations (Local `$0` Scope)
- **No cloud deployment**: Runs on `127.0.0.1` only (`DSD-026`).
- **No Redis / S3 / Malware scanning**: Uses MongoDB outbox (`DSD-020`) and local disk (`DSD-023`).
- **Async AI categorization (`DPLAN-021`)**: Deferred in `$0` demo (`DSD-018`); client-side keyword hints (`DSD-029`) are used instead.
- **OpenAI repro-step generation (`DSD-030`)**: Requires `OPENAI_API_KEY` in `apps/api/.env`; otherwise falls back to free rule-based drafts.
