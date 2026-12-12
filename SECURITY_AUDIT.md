# Poppy security audit

Date: 12 December 2026 (Africa/Nairobi). Reviewed checkout: `7921967`.

## Remediation follow-up, 12 December 2026

- **Issue 1 — current tree cleaned, historical exposure remains.** Live remote main matched local commit `8b90df2`. The tree excludes .env and 998 generated artifacts. All 999 files remain locally and are ignored. Both local secrets differ from the old values. Older commits still contain the original values. Reuse outside this checkout is unknown. No history rewrite was performed.
- **Issue 2 — fixed locally.** Logout revokes the server session before browser cleanup and expires the cookie even if cleanup fails. After a failure or two-second wait, the sign-in page warns the user to close remaining account windows manually. Signing out of Poppy does not revoke third-party social sessions.
- **Issue 3 — fixed locally in companion 2.1.** The worker verifies the session through the studio tab before accepting actions. Private items and editor grants are keyed by account and sign-in. The panel locks on workspace changes and rechecks access every three seconds while visible. Old data stays locked in extension session storage until the browser session ends. Reminder notifications remain generic. Reload the extension and studio after updating.
- **Verification.** All 50 project tests, both updated audit checks and the frontend build passed. An unpacked extension in disposable Chromium with synthetic accounts and an in-memory API showed the caption and a seeded clip disappearing on logout, rejected a signed-out compose request and showed an empty panel for the second account. Editor isolation was tested with mocked scripting. Live social sites were not exercised. Issue 4 remains open.

### Fresh verification and issue 4 remediation, 12 December 2026

- **Issue 3 verified locally.** Re-read the worker, bridge, panel and authenticated companion endpoint. Fresh runs passed all 50 project tests, both audit regressions, the frontend build and the disposable Chromium extension isolation test. Checks cover signed-out rejection, account switching, fresh-sign-in scopes, editor isolation and consumption, and caption/clip removal from the visible panel on logout. Editor filling remains mocked; live social sites were not exercised. Reload the installed extension and studio to apply companion 2.1.
- **Issue 4 fixed locally in configuration.** `.dockerignore` now denies the context by default and admits only the package manifests, frontend entry/configuration and `src/`, `public/`, `scripts/`, and `worker/`. Trailing exclusions also block runtime directories, environment files, npm credentials, private-key files and SQLite databases inside those allowed directories. `Dockerfile` now copies explicit inputs instead of `COPY . .`, with exact package filenames in both stages. Root `data/`, `.work/`, `.wrangler/`, Git history and the archived application are outside the allowlist.
- **Verification limits.** Reviewed the allowed source inventory and Docker copy inputs; `git diff --check` passed. Docker, Podman and Go are unavailable here, so no actual Docker context export, container build or Docker matcher test was run. The frontend build does not establish container runtime readiness. Prior remote/shared builder use and cache retention remain unknown; this change does not remove historical caches. No commit was made.

The sections below describe the original audit before remediation, including the earlier statement that issue 4 remained open.

## Result and scope

Four findings require remediation. No critical or high-severity exploit was confirmed in the active local-only server. This is a source and isolated-test audit, not certification or proof that the application has no other vulnerabilities.

Reviewed the active Node entry point, authentication and OAuth, account-scoped SQLite access, publishing approvals and browser-worker IPC, React data rendering, browser companion, AI proxy, Git tracking, Docker configuration, and the root dependency lockfile. Severity assumes the current loopback-only deployment and possible account switching within the same OS/browser profile.

The archived `legacy-owedpath-2026-11-19` application was inventoried but not comprehensively audited. Old Express authentication/routes and automated-posting adapters are not mounted by the active server; their weaknesses are not counted as active remote exploits. No public deployment, real Google exchange, real social login/publishing, or Docker build was exercised. Repository visibility and whether sensitive files were pushed to a remote remain unknown.

## Findings

### 1. Medium — secrets and browser artifacts remain tracked by Git

**Certain:** `.env:2-3` contains nonempty 64-character `JWT_SECRET` and `SESSION_SECRET` values. `git ls-files .env` confirms tracking, and `git log -- .env` identifies commit `39e4dd5`. `.gitignore:1` does not remove already tracked files.

`git ls-files .work` also returned 999 tracked files, including Chromium `Cookies`, `Login Data`, `History`, and `Local State` artifacts. `.gitignore:6` likewise does not protect already tracked profiles. Anyone with repository access receives committed secrets/artifacts; future changes to tracked profile files can be included in commits despite the ignore rule.

**Impact limits:** the active `src/localApi.js` uses random opaque sessions and does not use these JWT/session secrets. Therefore this is not evidence of a current authentication bypass. Read-only count queries found zero cookies in all seven inspected cookie databases, and zero saved logins/history URLs in the six inspected general Chromium profiles. No live social credential exposure was demonstrated. Historical profile contents and other browser-storage formats were not exhaustively examined. The current `data/` files are not tracked.

**Remediation:** stop tracking `.env` and all runtime profile artifacts while preserving local copies; keep only a placeholder environment template. Rotate these secrets anywhere they have actually been used. If the repository was shared, assess historical exposure and coordinate any history cleanup. Revoke social sessions only where exposure is established. Do not assume adding another ignore rule removes existing Git history.

### 2. Medium — browser cleanup failure prevents session revocation on logout

**Certain, reproduced:** `src/localApi.js:103-106` awaits `browserWorkflow.closeUser()` before deleting the login session and expiring its cookie. Cleanup can throw when an account action is busy (`src/posting/browserWorkflow.js:183-185`) or the worker is stopping (`src/posting/browserWorkerClient.js:115-117`). The catch returns an error without revoking the session.

The isolated reproduction registered a synthetic account, injected a worker-cleanup failure, and received `503` on logout with no expired cookie. Reusing that cookie against `/api/auth/me` still returned `200`. Normal logout then returned `200`, and the same cookie returned `401`.

**Impact:** a valid bearer session remains usable after an attempted sign-out during worker failure. The UI does display an error rather than falsely reporting success, which reduces the severity, but revocation should not depend on browser availability.

**Remediation:** revoke the server session and expire the cookie regardless of browser cleanup success. Handle browser cleanup as a separately reported/retried operation; do not restore authentication if cleanup fails. Preserve the rule against replaying uncertain publishing actions.

### 3. Medium — companion data and selected editors are not scoped to a Poppy account

**Certain, reproduced with a mocked extension runtime:** `extension/worker.js:47-50,63-64` stores editor selections under `editor-<platform>`, with no workspace owner. `extension/worker.js:164` stores a single global caption. `extension/panel.js:42` loads all session items without authentication or owner filtering. The message handler at `extension/worker.js:171-174` checks the studio origin but does not verify the signed-in Poppy account. The logout flow does not clear companion state.

The reproduction preloaded a synthetic selected editor and sent a `fill` request from the permitted origin without any account/session identity. The worker invoked the mocked scripting API and reported the editor filled.

**Impact:** when people switch Poppy accounts in the same browser profile, previous captions/clips remain available in the extension, and an unexpired selected editor can be consumed by another account or by same-origin code on the signed-out page. This does not demonstrate an arbitrary external website bypass, and filling an editor does not automatically publish its contents. It requires access to the same browser profile and a previously selected editor for the fill case.

**Remediation:** bind editor grants and private companion data to a verified active workspace, invalidate grants on sign-out/account change, and clear or lock captions/clips accordingly. Do not trust a caller-supplied owner string as authentication. Add account-switch and signed-out-request tests.

### 4. Medium — Docker build context includes private runtime data

**Certain from configuration:** `.dockerignore:1-7` excludes `.env`, dependencies and `dist`, but not `data/`, `.work/`, or `.wrangler/`. `Dockerfile:7` uses `COPY . .`, so a build from this working directory can send local databases/browser profiles to the builder and place them in the build-stage filesystem/cache. Local `data/` and `.work/browser-profiles/` directories exist.

**Impact limits:** no Docker build or remote upload was performed during this audit. The final stage selectively copies application directories, so this is a build-context/cache exposure, not a claim that the final runtime image necessarily contains those private files. Risk is greater with remote builders or exported/shared build caches.

**Remediation:** exclude private runtime/state directories and alternate secret files from Docker context; preferably copy only an explicit source allowlist. If builds have already used a remote/shared builder, assess its cache retention and access before deciding what cleanup or credential rotation is required.

## Verified controls and validation

- The active server binds to `127.0.0.1` (`scripts/start-local-server.mjs:133`), with host/origin checks before API processing.
- Workspace databases derive from the authenticated account rather than a caller-selected workspace; isolation tests passed.
- Passwords use salted scrypt; session tokens are randomly generated and stored as hashes. OAuth uses browser-bound state and PKCE; mocked replay tests passed.
- Publishing approvals are bound to snapshots, consumed before submission, and do not automatically retry uncertain outcomes. Worker environment filtering and crash-isolation tests passed.
- Static responses set a restrictive CSP; active React/extension rendering reviewed did not reveal a confirmed direct HTML injection sink. This does not constitute exhaustive XSS proof.
- `npm audit --json`: zero reported vulnerabilities for the root dependency graph at audit time. This does not cover the archived app or prove absence of unknown vulnerabilities.
- `npm test`: **48 passed, 0 failed**. Initial execution was blocked by sandbox `spawn EPERM`; the approved retry completed successfully. Tests use in-memory or disposable fixture databases and simulated publishing.
- `node --test .work/security-audit/reproduction.test.mjs`: **2 passed**, confirming findings 2 and 3 against existing behavior. Passing these audit reproductions means the weaknesses were demonstrated, not fixed. Extension behavior was mocked, not exercised in a live browser.

## Local deliverables and next actions

Only this report and `.work/security-audit/reproduction.test.mjs` were added for the audit. Tests also generated disposable fixtures under `.work/`. Application code, credentials, Git index and history were not changed; no commit was made.

Prioritize repository-secret/artifact cleanup and logout revocation, then companion account isolation and Docker context exclusions. Validate each fix with regression tests; replace the vulnerability-demonstration assertions with assertions for the corrected behavior.
