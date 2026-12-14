# Poppy read-only project audit

**15 December 2026** · Branch `main` · Commit `17381da`

**Release recommendation ? Hold public deployment.** Nine of ten findings have code fixes. Finding 04 remains open. The production build and all 79 local tests passed. [Remaining work](#remaining-work) covers credential verification, deployment checks and product improvements.

The audit identified **4 high, 5 medium and 1 low** priority findings. The review covered the active Node API, React frontend, browser companion, publishing workflow, deployment configuration and Git history. Findings are based on source inspection unless a check is explicitly recorded below. The user-facing effects were not reproduced in a running application.

## Follow-up on 15 December 2026

The original findings below describe commit `17381da`. The following changes were made after the read-only review.

| Finding | Local commit | Change |
| --- | --- | --- |
| 01 | `7121b2c` | Check the displayed owner against the session and revalidate on focus. |
| 02 | `5cb0a14` | Save and restore channel IDs, including the primary destination of a batch. |
| 03 | `a554f82` | Reject oversized images before writing. Previously truncated images cannot be reconstructed from the saved value alone. |
| 04 | Open | Historical credential use and revocation cannot be established from the checkout. No credentials or Git history were changed. |
| 05 | `ea8b47a` | Preserve the draft and suggestion when insertion exceeds the editor limit. |
| 06 | `887c416` | Check pending notifications before replacing a schedule. |
| 07 | `39538ec` | Enforce platform limits for reminders and allow drafts up to 10,000 characters. |
| 08 | `656d282` | Copy published items to new drafts and reject edits to published originals. |
| 09 | `61b6f62` | Update account labels in place while preserving platform and ID. |
| 10 | `0fef332` | Clarify the scope of workspace deletion. |

**Follow-up verification.** The production build passed with a 559 kB minified chunk warning. All 79 tests passed at `bb3e690`, including five Chromium checks. The server capacity test now waits for request acknowledgement (`0ff6c10`). Browser checks cover workspace headers and restoration of a non-default Instagram account (`1697071`, `bb3e690`). Account mismatch rejection was tested at the API level. Live social accounts, hosted infrastructure, Docker and external credential revocation remain unverified.

## Original high-priority findings

### 01. A stale tab can save content to the wrong workspace

[AuthGate.jsx](src/components/AuthGate.jsx#L17) loads the account on mount. [api.js](src/lib/api.js#L29) sends workspace requests to `/api/default/` using the current browser cookie. [localApi.js](src/localApi.js#L224) resolves that alias to the account associated with the cookie.

If another tab switches accounts, the first tab can still display the previous account's drafts. Saving a new item from that tab can put its contents into the newly signed-in account.

**Fix and verify.** Bind requests to the displayed account ID and invalidate stale tabs when the session changes. In a two-tab test, switch accounts in one tab and confirm that the other cannot save its content to the new workspace.

### 02. Saving discards the selected publishing account

[ComposerPage.jsx](src/pages/ComposerPage.jsx#L95) supplies an Instagram handle as the channel identifier. [App.jsx](src/App.jsx#L185) gives the platform name precedence over that identifier. Two different Instagram destinations can therefore both be stored as `instagram`.

**Fix and verify.** Save a stable channel ID and restore it when reopening a draft. Save drafts for two accounts on the same platform and check each destination after reloading.

### 03. Large embedded images can be silently truncated

The [HTTP server](scripts/start-local-server.mjs#L21) accepts request bodies up to 8,000,000 bytes. The [single-post handler](src/localApi.js#L341) uses a [text helper](src/localApi.js#L54) that slices the image string to 6,000,000 characters before checking its prefix. A truncated image can pass that check and be saved as a successful update.

**Fix and verify.** Reject oversized images before modifying the record. Test the size boundary and confirm a rejected update leaves the original image intact.

### 04. Historical secret fields remain in Git

Commits `39e4dd5` and `6448846` contain historical `.env` files with populated `JWT_SECRET` and `SESSION_SECRET` fields. The current file is untracked, and the current entries differ from the historical ones. The review did not establish whether the old values were deployed, reused elsewhere or revoked. No secret values are included in this report.

**Fix and verify.** Confirm where the historical values were used, revoke or rotate any still in use, and record the result without including credentials.

## Other original findings

| ID | Priority | Finding and evidence | Recommended correction |
| --- | --- | --- | --- |
| 05 | Medium | [AI suggestion insertion](src/pages/ComposerPage.jsx#L189) slices the combined text to 5,000 characters. The [editor](src/pages/ComposerPage.jsx#L346) accepts 10,000. Inserting a suggestion can remove existing text. | Preserve the original caption and warn before exceeding the applicable limit. |
| 06 | Medium | [Reminder synchronization](extension/worker.js#L148) replaces the owner's schedule with future times before checking for overdue reminders. A refresh just before alarm processing can suppress a notification. | Process due entries before replacement and test refreshes at the alarm boundary. |
| 07 | Medium | [Batch creation](src/localApi.js#L246) enforces platform character limits. [Single-post saves](src/localApi.js#L341) omit that check. | Share validation for scheduled posts and define whether drafts may exceed platform limits. |
| 08 | Medium | The [calendar](src/pages/CalendarPage.jsx#L85) offers editing for published items. The [save handler](src/localApi.js#L350) can change their status to draft while retaining the publication timestamp. | Preserve the published record and create a new draft for edits. |
| 09 | Medium | [Channel writes](src/localApi.js#L335) accept updates to existing IDs, then execute a [plain insert](src/localApi.js#L356) that can conflict with the existing key. | Implement an explicit update or reject unsupported methods. Test updates against an existing channel. |
| 10 | Low | [Deletion prompts](src/App.jsx#L240) describe device-local deletion even when the request removes a server-backed record. | Describe the affected workspace in the confirmation and success messages. |

## Feature readiness at the original audit

| Area | Assessment at the audited commit |
| --- | --- |
| Registration, password login and recovery | Implemented. Runtime behavior remains unverified. |
| Google sign-in | Implemented. Live OAuth flow unverified. |
| Workspace separation | Server-side account checks present. Stale-tab risk remains. |
| Drafts, photo editing and calendar | Implemented with the integrity issues above. |
| Scheduling and batch creation | Creates reminders for user review. Delivery timing unverified. |
| Browser companion | Implemented. Live platform compatibility unverified. |
| Unattended publishing | The [active API](src/localApi.js#L318) rejects direct publishing requests. |
| Inbox synchronization | The [messages route](src/localApi.js#L313) reports synchronization and delivery as unavailable. |
| AI captions and images | Provider integration present. Live service unverified. |
| Docker and production hosting | Configuration present. Runtime and public deployment unverified. |

## Safeguards observed

- Password hashing with scrypt, hashed session tokens, session expiry, login throttling, password recovery and session revocation.
- OAuth state verification and PKCE.
- Per-workspace SQLite storage, directory ownership checks, hosted storage quotas and request limits.
- Transactional batch creation with duplicate protection, publishing history and recovery mechanisms.
- A restrictive [Docker build context](.dockerignore) and [automated release checks](.github/workflows/release-checks.yml).

These observations establish that the controls exist in source. Their runtime effectiveness remains to be tested.

## Original read-only verification and limitations

| Check | Result |
| --- | --- |
| Git working tree | Clean before and after the original audit. This report was added separately afterward. |
| JavaScript, JSX and MJS syntax | 102 files parsed successfully across source, scripts, extension, worker and tests. |
| Git diff whitespace check | Passed on the clean working tree. |
| Tracked files | No tracked files under the root `data`, `dist` or `node_modules` directories. Root `.env` untracked. |
| Git history | Historical environment entries confirmed. |
| Automated tests, production build and Docker runtime | Not executed. |
| Live social publishing, external integrations and production infrastructure | Not tested. |
| Dependency vulnerability database | Not checked. |

The original audit did not modify project files, start services or change database records.

## Remaining work

### Before public deployment

1. **Verify historical credentials (finding 04).** Identify where the old values were used, revoke or rotate any still active, and record confirmation without storing secret values.
2. **Verify Docker and persistent storage.** Build and start the image with a disposable volume. Create a test workspace, replace the container, and confirm the workspace and drafts survive.
3. **Check hosted authentication and recovery.** Verify HTTPS, proxy settings, session isolation and sign-out on the intended host. Restore a backup into an isolated environment and check the recovered records.
4. **Validate the publishing workflow.** Use authorized test accounts to verify the intended destination, caption, media and reminder. Confirm the result on the platform before recording success.

### Product improvements

5. **Reduce the frontend bundle.** Investigate the 559 kB minified chunk, defer code that is unnecessary at startup, and compare initial download size and load time before and after the change.
6. **Add inbox synchronization.** Start with one supported provider. Verify account isolation, message ordering, duplicate handling and delivery failures before enabling the feature for users.
