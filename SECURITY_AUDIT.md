# Poppy consolidated audit and five-phase improvement plan

Updated 15 December 2026. This merges both audit files and the latest security review. Original finding IDs and evidence are preserved below. Public release remains on hold pending the open acceptance work. Nine project findings have code fixes. The latest combined local run passed 79 tests at bb3e690, including five Chromium checks. The build passed with a 559 kB chunk warning.

The original reports in Phase 5 retain their review dates. Later follow-ups supersede earlier defect descriptions. Historical local Docker, restore and loopback HTTPS successes do not establish current public deployment acceptance.

## Phase 1 - Identity, credentials and workspace isolation

**Partially complete.** Project finding 01 was fixed in 7121b2c. Displayed-owner checks and focus revalidation address stale account tabs. Existing protections include scrypt password hashing, hashed sessions, secure hosted cookies, OAuth PKCE/state, session revocation, origin validation and explicit proxy trust.

- **04 / SEC-01, high, open.** Historical secret fields remain in Git. Current values differ, but deployment use and revocation remain unknown. Establish usage and revoke any still-active credentials.

- **SEC-02, high for public registration, open.** Password signup grants access before email ownership verification. Implement verification and test expiry, replay and legitimate-owner recovery.

- **SEC-05, locally verified.** SQLite counters survive reopening. The default cross-client limit is 60 attempts per email per minute, alongside client limits. This can temporarily throttle legitimate users. Multi-host operation remains unverified.

**15 December verification.** All 18 targeted authentication tests passed locally, including database reopening, expiry, cross-client limits, session revocation, proxy validation and workspace isolation. Password registration still opens a session immediately. SMTP credentials, historical revocation evidence and intended-host acceptance remain outstanding.

**Completion gate.** Record credential revocation evidence, verified email flows, session revocation, workspace isolation and abuse tests on the intended host. Covers historical P2 and credential exposure.

## Phase 2 - Content integrity and publishing correctness

**Code fixes complete locally. Live acceptance open.** On 15 December all 13 targeted publishing checks passed, including Chromium with synthetic social pages, companion isolation, reminders, single-use confirmation and disk-backed process restart recovery. No live publication was attempted. Preserve the following regression coverage.

| Finding | Fix | Commit |
| --- | --- | --- |
| 02 | Preserve selected account IDs in drafts and primary batch destinations | 5cb0a14 |
| 03 | Reject oversized images before writes | a554f82 |
| 05 | Preserve captions during AI suggestion insertion | ea8b47a |
| 06 | Deliver due reminders when refresh races the alarm | 887c416 |
| 07 | Enforce reminder limits while permitting longer drafts | 39538ec |
| 08 | Copy published posts into new drafts and protect originals | 656d282 |
| 09 | Update account labels without changing identity | 61b6f62 |
| 10 | Clarify workspace deletion | 0fef332 |

Previously corrupted images cannot be reconstructed from truncated saved values. Scheduling creates reminders. Companion publishing requires final review and submission in the platform tab. Unattended publication is unavailable through the active API.

**Completion gate.** Use authorized accounts to verify destination, caption, media, reminder delivery and platform results. Preserve approval expiry, single-use confirmation and unknown-outcome recovery without automatic replay. Covers publishing aspects of historical P1/P3.

## Phase 3 - Privacy, retention and recovery

**Local implementation verified on 15 December. Off-host acceptance remains open.** See [backup and restore instructions](README.md) before upgrading.

- **SEC-03.** Settings clears up to 20 saved gallery photos for this workspace and browser. Photos persist after logout until removed or replaced. Chromium verified that another workspace's gallery remains intact.
- **SEC-04.** Restores invalidate password hashes, recovery codes, sessions and OAuth states. The operator must independently verify each password account owner and issue a confidential replacement code offline. The Docker rehearsal rejected the old password, reset the account and reopened its draft.
- **SEC-06.** Settings offers a browser-specific AI opt-out for this workspace. Both editors disclose external processing. Chromium confirmed the opt-out disabled writing assistance and a topic request omitted draft text using an intercepted endpoint.
- **SEC-07.** New backups require POPPY_BACKUP_KEY. AES-256-GCM protects database contents and a keyed manifest authenticates the file list. Temporary SQLite copies and restored files require protected storage. Legacy plaintext snapshots need supervised migration. Wrong-key and corruption tests passed. Docker restored two databases on separate local volumes.
- **SEC-08.** Disconnecting reminders clears the current workspace schedule and pauses sync. The extension test verified isolation. Existing installations need the updated companion.

**Proposed operational targets pending approval.** The backup operator should retain a daily encrypted off-host copy with a 24-hour recovery point target. The recovery lead should test a four-hour service recovery target, separate key retrieval and verified owner handoff. Assign named operators and measure these targets on the intended infrastructure. No off-host restore or production key custody was verified.

Existing companion captions, clips and editor grants are scoped to account and sign-in. Snapshot integrity, offline ownership and incomplete-output checks exist. Historical local restore drills passed.

**Completion gate.** Verify shared-device cleanup, AI disclosures, encrypted off-host restoration and post-restore credentials. Record recovery objectives and operational ownership. Covers recovery aspects of historical P5.

## Phase 4 - Hosted deployment, capacity and operations

**Locally exercised. Public acceptance remains open.** The 15 December Phase 4 run built poppy:phase4 and passed the Compose rehearsal, Nginx TLS and Chromium companion check, five alert/capacity tests and the Docker recovery rehearsal. See [deployment and incident procedures](README.md#single-host-deployment-and-incident-response).

The disposable API handled 160 reads at concurrency eight with 18.7 ms p95. The separate TLS test measured 200.3 ms p95 across 120 reads at concurrency six. The affected workspace recovered in 59.955 seconds after 118 throttled probes. An isolated HTTPS receiver acknowledged alerts. Volume contention, restart persistence and encrypted recovery of two databases passed on one machine. These measurements are local observations. They do not establish production capacity or independent off-host receipt.

**Still required.** Confirm intended-host DNS, certificates, network restrictions, sustained representative traffic, production alert receipt, a restore on independent infrastructure and distribution of the companion built for the actual domain.

 Use the authenticated Node backend, exact public HTTPS origin, one trusted TLS proxy and companion mode. The standalone Cloudflare worker does not replace the Node backend. Complete origin-specific extension distribution.

Keep one API process per local SQLite directory. Shared/network filesystems and distributed writers remain unsupported. The existing ownership tests cover contention, restart recovery and transfer.

Historical follow-ups report Node 24 Docker, non-root operation, health probes, persistent volume replacement, ownership rejection and loopback TLS success. Revalidate the release image, volume permissions, DNS, trusted certificates, proxy header replacement and network restrictions on the actual host.

Pagination, bounded database connections, workspace quotas, request limits, AI stream/concurrency controls and disk warnings are implemented. Verify sustained workload behavior, off-host alert receipt and incident procedures.

**Completion gate.** Demonstrate hosted authentication/isolation, safe saturation and recovery, persistent container restart, alert receipt and an off-host restore. Covers historical P1/P3/P4 and capacity aspects of P5.

## Phase 5 - Release assurance, product completion and evidence

**Release hold.** Revision b1c007d passed a clean npm ci, production build and 81 local tests on 15 December. The Docker image poppy:phase5 passed Compose startup, TLS and Chromium companion checks, volume replacement and encrypted recovery. GitHub Actions returned HTTP 404 for the unauthenticated query. Remote CI and live integrations remain unverified.

Wrangler 4.173.1 resolved five high development dependency findings. npm reported zero advisories on the updated lockfile. The build retains a styled-components peer warning. With identical clean dependencies, deferring workspace loading reduced JavaScript referenced by the sign-in HTML from 308,281 to 233,217 bytes (94,732 to 74,162 gzip). This measures bytes, not elapsed page load time.

Trivy scanned the Docker image offline after refreshing its advisory database. It reported 288 package findings across 159 advisory IDs, including 260 Debian and 28 Node package findings. Of 46 high rows, 38 listed fixed versions. The single critical zlib1g flag is likely inapplicable under [Debian Bookworm guidance](https://security-tracker.debian.org/tracker/CVE-2023-45853) because that component was not built. Review high findings, update runtime packages and rescan before release. The corrected scanner is in 7f9d2bb.

Inbox synchronization is currently unavailable. Treat it as product expansion, beginning with one provider and testing isolation, ordering, duplicate handling and delivery failures. It is not a prerequisite for a release that explicitly excludes inbox support.

**Completion gate.** Record the release revision, passing checks, advisory findings, live acceptance and remaining limitations. Close applicable gates in Phases 1?4 before approving public deployment.

The evidence below is retained from both source files. Original claims apply to their stated revisions. The latest security review was source-based, confirmed no critical exploit and performed no penetration testing.

### Preserved project audit and remediation evidence

### Poppy read-only project audit

**15 December 2026** · Branch `main` · Commit `17381da`

**Release recommendation ? Hold public deployment.** Nine of ten findings have code fixes. Finding 04 remains open. The production build and all 79 local tests passed. [Remaining work](#remaining-work) covers credential verification, deployment checks and product improvements.

The audit identified **4 high, 5 medium and 1 low** priority findings. The review covered the active Node API, React frontend, browser companion, publishing workflow, deployment configuration and Git history. Findings are based on source inspection unless a check is explicitly recorded below. The user-facing effects were not reproduced in a running application.

#### Follow-up on 15 December 2026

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

#### Original high-priority findings

##### 01. A stale tab can save content to the wrong workspace

[AuthGate.jsx](src/components/AuthGate.jsx#L17) loads the account on mount. [api.js](src/lib/api.js#L29) sends workspace requests to `/api/default/` using the current browser cookie. [localApi.js](src/localApi.js#L224) resolves that alias to the account associated with the cookie.

If another tab switches accounts, the first tab can still display the previous account's drafts. Saving a new item from that tab can put its contents into the newly signed-in account.

**Fix and verify.** Bind requests to the displayed account ID and invalidate stale tabs when the session changes. In a two-tab test, switch accounts in one tab and confirm that the other cannot save its content to the new workspace.

##### 02. Saving discards the selected publishing account

[ComposerPage.jsx](src/pages/ComposerPage.jsx#L95) supplies an Instagram handle as the channel identifier. [App.jsx](src/App.jsx#L185) gives the platform name precedence over that identifier. Two different Instagram destinations can therefore both be stored as `instagram`.

**Fix and verify.** Save a stable channel ID and restore it when reopening a draft. Save drafts for two accounts on the same platform and check each destination after reloading.

##### 03. Large embedded images can be silently truncated

The [HTTP server](scripts/start-local-server.mjs#L21) accepts request bodies up to 8,000,000 bytes. The [single-post handler](src/localApi.js#L341) uses a [text helper](src/localApi.js#L54) that slices the image string to 6,000,000 characters before checking its prefix. A truncated image can pass that check and be saved as a successful update.

**Fix and verify.** Reject oversized images before modifying the record. Test the size boundary and confirm a rejected update leaves the original image intact.

##### 04. Historical secret fields remain in Git

Commits `39e4dd5` and `6448846` contain historical `.env` files with populated `JWT_SECRET` and `SESSION_SECRET` fields. The current file is untracked, and the current entries differ from the historical ones. The review did not establish whether the old values were deployed, reused elsewhere or revoked. No secret values are included in this report.

**Fix and verify.** Confirm where the historical values were used, revoke or rotate any still in use, and record the result without including credentials.

#### Other original findings

| ID | Priority | Finding and evidence | Recommended correction |
| --- | --- | --- | --- |
| 05 | Medium | [AI suggestion insertion](src/pages/ComposerPage.jsx#L189) slices the combined text to 5,000 characters. The [editor](src/pages/ComposerPage.jsx#L346) accepts 10,000. Inserting a suggestion can remove existing text. | Preserve the original caption and warn before exceeding the applicable limit. |
| 06 | Medium | [Reminder synchronization](extension/worker.js#L148) replaces the owner's schedule with future times before checking for overdue reminders. A refresh just before alarm processing can suppress a notification. | Process due entries before replacement and test refreshes at the alarm boundary. |
| 07 | Medium | [Batch creation](src/localApi.js#L246) enforces platform character limits. [Single-post saves](src/localApi.js#L341) omit that check. | Share validation for scheduled posts and define whether drafts may exceed platform limits. |
| 08 | Medium | The [calendar](src/pages/CalendarPage.jsx#L85) offers editing for published items. The [save handler](src/localApi.js#L350) can change their status to draft while retaining the publication timestamp. | Preserve the published record and create a new draft for edits. |
| 09 | Medium | [Channel writes](src/localApi.js#L335) accept updates to existing IDs, then execute a [plain insert](src/localApi.js#L356) that can conflict with the existing key. | Implement an explicit update or reject unsupported methods. Test updates against an existing channel. |
| 10 | Low | [Deletion prompts](src/App.jsx#L240) describe device-local deletion even when the request removes a server-backed record. | Describe the affected workspace in the confirmation and success messages. |

#### Feature readiness at the original audit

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

#### Safeguards observed

- Password hashing with scrypt, hashed session tokens, session expiry, login throttling, password recovery and session revocation.
- OAuth state verification and PKCE.
- Per-workspace SQLite storage, directory ownership checks, hosted storage quotas and request limits.
- Transactional batch creation with duplicate protection, publishing history and recovery mechanisms.
- A restrictive [Docker build context](.dockerignore) and [automated release checks](.github/workflows/release-checks.yml).

These observations establish that the controls exist in source. Their runtime effectiveness remains to be tested.

#### Original read-only verification and limitations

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

#### Remaining work

##### Before public deployment

1. **Verify historical credentials (finding 04).** Identify where the old values were used, revoke or rotate any still active, and record confirmation without storing secret values.
2. **Verify Docker and persistent storage.** Build and start the image with a disposable volume. Create a test workspace, replace the container, and confirm the workspace and drafts survive.
3. **Check hosted authentication and recovery.** Verify HTTPS, proxy settings, session isolation and sign-out on the intended host. Restore a backup into an isolated environment and check the recovered records.
4. **Validate the publishing workflow.** Use authorized test accounts to verify the intended destination, caption, media and reminder. Confirm the result on the platform before recording success.

##### Product improvements

5. **Reduce the frontend bundle.** Investigate the 559 kB minified chunk, defer code that is unnecessary at startup, and compare initial download size and load time before and after the change.
6. **Add inbox synchronization.** Start with one supported provider. Verify account isolation, message ordering, duplicate handling and delivery failures before enabling the feature for users.


### Preserved historical security audit and follow-ups

﻿# Poppy security audit and production readiness

#### Follow-up on 14 December 2026

**Hosted release remains on hold.** The findings below describe the earlier reviewed revision. See [the current readiness plan](PRODUCTION_READINESS_PLAN.md) for outstanding work.

- P1–P3 now have a hosted companion model, trusted proxy validation, HTTPS cookies and exclusive SQLite ownership. The container rejected a competing owner. Actual public traffic and provider acceptance are outstanding.
- P4 passed a local Node 24 Docker build and rehearsal under Ubuntu WSL. The non-root process served assets and the API to a simulated proxy peer, passed its internal probe and preserved an account and draft across container replacement.
- P2/P5 recovery now includes password changes, hashed single-use recovery codes, revoking all sessions and offline SQLite snapshots. A disposable two-database restore passed. Password-registration email ownership and off-host recovery remain open.
- P5 now includes paged summaries, a bounded hosted SQLite pool, workspace storage and traffic limits, AI stream and concurrency limits, disk monitoring and structured warnings. The running server recovered from saturation. Docker logs recorded quota exhaustion. Confirm notification delivery and sustained workload behavior on the target host.
- P6 passed 79 release checks and a separate loopback TLS test. The latter used an ephemeral certificate, real Nginx, the Docker API, a built UI and the packaged extension. It covered cookie flags, HSTS, caption and reply isolation, logout, a second account and attachment handling. Git tracks no root node_modules or dist files. Windows and Docker outputs matched across 17 frontend files. Remote CI execution and live integrations remain unverified.
- Local recovery now checks offline ownership, rejects corrupt snapshots and protects incomplete outputs. Docker repeated the restore drill and verified the persistent local alert journal. The current scope is localhost. Public certificate trust, off-host backup protection and external alert receipt remain unverified.
- A limited comparison of credential-like fields from root `.env` revisions `39e4dd5` and `6448846` found no exact match in local configuration. Provider revocation, deployment secrets and builder caches were outside that comparison.

#### Historical audit

Date: 12 December 2026 (Africa/Nairobi). Reviewed commit: `f7bd110`.

#### Verdict

**NO-GO for hosted production.** Hosted use is the intended target confirmed by the owner during this audit. The repository's existing local-only README describes current implementation constraints, not the intended product scope. Those constraints are release blockers. Passing local tests does not establish hosted readiness.

No critical exploit was confirmed. The prior logout and companion isolation defects are fixed in the reviewed code, and Docker context exclusions have improved. Public deployment, container operation, real provider integration, restore capability and complete end-to-end behavior remain unverified or blocked. This report supersedes the earlier audit's contradictory open/fixed statements.

Evidence labels: **Certain** means inspected code/configuration or a reproducible observation; **Likely** means an inference that still needs deployment verification; **Unknown** means not tested. Severity below considers the intended hosted deployment; findings conditional on exposing the API are identified explicitly.

#### Scope and method

Reviewed the active Node entry point, API authentication/authorization, SQLite storage, browser-worker IPC, publishing journal and approvals, companion worker/bridge/panel, optional AI proxy, frontend integration, package manifests, Git tracking, Docker and Wrangler configuration. Historical Express routes and the archived application are not the active Node server and were not comprehensively audited.

Tests used in-memory workspace databases or disposable fixtures. Browser posting used intercepted synthetic pages, never real social accounts. Node version: `v24.20.0`. Initial test/build attempts hit sandbox `spawn EPERM`; approved execution outside that sandbox completed. No deployment, real posting, credential rotation, history rewrite or production data migration was performed.

#### Open findings and release blockers

##### Implementation update: companion architecture (12 December 2026)

**Certain:** the owner selected the user's own browser/companion. Explicit `POPPY_PUBLISHING_MODE=companion` now rejects managed-browser status/open/prepare/confirm/close routes and skips worker cleanup on logout/account removal. Authentication responses carry the mode so the composer and settings omit managed-browser controls. Invalid configured modes fail startup; unset mode preserves legacy local behavior. Existing environment files and profiles were not changed.

The extension package builder accepts one HTTPS studio origin (or the fixed local development origin), includes only listed extension assets and rejects wildcard/credential/path/query/fragment configuration. Chrome hostname permissions are paired with exact runtime origin checks, including port. Social cookies stay in the user's browser; final approval is the user's click in the actual platform tab. No automatic or independently verified publication is claimed.

**Verified:** all 56 unit/API tests passed, including companion API guards and package validation. Fresh production build passed into `.work/companion-build-current` with the existing large-chunk warning. A real Chromium test using intercepted HTTPS pages passed session verification, wrong-port rejection, logout locking and second-account isolation. A separate Chromium test against the fresh build/in-memory API passed companion-mode settings/composer controls and draft saving. Initial sandbox attempts could not spawn processes; approved execution completed. The existing VM-based companion regression was updated to load the shared extension configuration.

**Update:** public backend access configuration and HTTPS cookie/proxy policy are now implemented under P2 below. Extension distribution, live social sign-in/editor filling/submission, and hosted acceptance remain open. These changes partially address P1; they do not close its release gate or the remaining findings below. No public deployment or real social post was made.

##### P1 — Hosted access and companion acceptance remain incomplete

**Certain:** the companion architecture and configurable hosted Node access are implemented. `src/auth/hosting.js` validates an exact public HTTPS origin, explicit proxy IPs and companion mode at startup. `scripts/start-local-server.mjs` enforces the proxy policy before serving API or static requests. It supports configurable binding and refuses port fallback in hosted mode. The origin-specific companion package is available; final platform review/submission stays in the user's own browser.

The standalone Cloudflare worker remains local-only and does not implement the authenticated Node backend. Extension distribution, deployment packaging, real social editor/sign-in/submission and public-domain acceptance remain unverified.

**Required:** configure and verify the actual TLS proxy, public origin and network restrictions; complete hosted companion acceptance. See the current README for the one-proxy configuration contract. Merely setting a bind address does not establish readiness.

##### P2 — Hosted authentication implemented; deployment acceptance remains open

**Certain; implementation update, 12 December 2026:** hosted session and OAuth cookies now have Secure in addition to HttpOnly and SameSite=Lax. Hosted responses set HSTS. API writes require exact-origin Origin or Referer evidence, with cross-site writes rejected. Hosted Google configuration rejects missing credentials or a callback different from the public origin's `/api/auth/google/callback`.

Only explicitly configured proxy socket IPs can forward hosted requests. Host must match the public origin, X-Forwarded-Proto must be HTTPS, and X-Forwarded-For must contain exactly one literal client IP. The proxy must overwrite these headers from trusted connection information; append-style chains are rejected. Incoming Forwarded/X-Forwarded-Host headers cannot choose the origin or client identity. Local mode continues to ignore forwarding headers.

The existing limiter allows 20 attempts per client/account and 100 per client per minute, with 20,000 maximum entries and Retry-After. A running-server regression verifies that a throttled client/account does not consume another client's quota or the remaining quota of another account. **Remaining:** limits are process-local and reset on restart; shared counters are necessary before deploying multiple API processes. Multi-hop proxies/CDNs are not supported by this policy. Distributed abuse and overload resistance have not been established.

**Fresh verification:** all **63 unit/API/process tests passed**, including seven hosted regressions for unsafe configuration, proxy/header spoofing, CSRF, secure sessions, tenant isolation, mocked OAuth and authenticated AI. A production build into `.work/stage2-build` passed with the existing large-chunk warning. A real Chromium test on an intercepted synthetic HTTPS origin passed Secure/HttpOnly/SameSite cookie checks, sign-in, companion controls, draft saving and logout against that build. The separate running-server test used synthetic proxy headers over loopback HTTP. Tests used memory databases/disposable fixtures; initial sandbox EPERM was resolved by approved execution outside process restrictions.

**Not verified:** actual public DNS, TLS certificates, proxy configuration/network isolation, public authentication/tenant isolation and live Google sign-in. No public deployment, existing `.env` edit, account-data migration or credential change was performed. Stage 2's implementation is locally verified; its public acceptance gate is still open.

Password recovery/change, email verification and an all-sessions revocation interface remain Stage 5 work. They are not added by these hosted transport/authentication changes.

##### P3 — Single-process data ownership implemented and verified

**Remediated for the supported single-process/local-filesystem architecture, 12 December 2026.** `src/storage/ownership.js` holds an exclusive SQLite transaction on a dedicated `.poppy-owner.sqlite` file for the API process lifetime. Startup acquires it before listening; `getDb` also acquires it before opening disk-backed workspace databases. Another API process using that directory fails before recovery or request handling. Neither lock-file deletion nor PID/timeout-based takeover is used.

The original same-process reproduction is also fixed: `PublishingJobs` initialization is shared across service objects using the cached connection. Only the first initialization runs recovery. The server no longer falls back to another port, in either mode. Shutdown stops accepting connections and keeps ownership while HTTP requests and the browser worker drain, with a 15-second forced-exit deadline. Interrupted durable submit intent remains subject to the existing unknown-outcome/no-replay recovery policy.

**Fresh verification:** all **67 unit/API/process tests passed**. Four new disk-backed process regressions cover simultaneous startup, contention during prepared/active jobs, forced-exit recovery, occupied-port failure, ownership transfer and graceful shutdown with a pending API request. Recovery expires unused approvals and marks an interrupted submission `submission_unknown` with one recorded attempt and zero new dispatches. A maintained regression verifies that another service object cannot recover live jobs in the same process. Tests used disposable data directories and synthetic workers; no real account data or social platform was changed.

**Limits:** one API process per directory on a local filesystem with working SQLite locks. Actual container-volume behavior remains Stage 4 acceptance work; shared/network filesystems and multi-host/distributed operation are unsupported. Stop pre-upgrade servers before starting this version, since older code does not participate in the ownership protocol. `POPPY_DATA_DIR` selects a directory without moving or migrating existing data. No deployment was performed.

##### P4 — Docker image is not a verified production runtime

**Certain configuration defects:**

- Both stages use `node:20-slim`, while the project recommends Node 24. Node 20 is end-of-life as of this audit; see the [official release schedule](https://github.com/nodejs/Release#release-schedule).
- Runtime installation uses `npm ci --omit=dev`, but `playwright` is supplied through the development dependency `@playwright/test`. `npm ls playwright --omit=dev` returns an empty tree. The active browser worker dynamically imports `playwright`.
- Chromium installation, browser system dependencies and a usable hosted display/review path are absent. [Playwright's Docker documentation](https://playwright.dev/docs/docker) identifies the browser and system dependency requirements.
- The health check calls `/api/default/health` without authentication. The active API returns **401**, reproduced in isolation. `curl` is not explicitly installed in this Dockerfile either.
- Hosted binding is now configurable with `POPPY_HOST`; actual container/proxy networking remains unverified.
- The Dockerfile does not explicitly create and assign ownership of `/app/data` and `/app/.work` before switching to `USER app`. The browser profiles also lack a declared persistence volume. **Likely:** permission/persistence failures under a conventional deployment; actual volume configuration was not available to test.

**Required:** use a supported runtime, declare runtime browser dependencies, provide a suitable browser architecture, provision writable persistent storage and implement an appropriate health probe. Build and start the actual image, check health/restart behavior, and verify volume permissions under its non-root user. Docker and Podman were unavailable; no container build or image vulnerability scan was performed.

##### P5 — Hosted resource limits and recovery evidence are incomplete

**Certain source gaps; medium availability risk when publicly exposed.** Authentication has bounded per-client/account limits, but authenticated CRUD/AI operations have no per-user quotas or general request limiter in the active API. Posts/ideas/channels list endpoints fetch every row (`src/localApi.js:216-218`), and `src/db.js:41-50,127` caches workspace connections without eviction. AI responses are fully buffered before output truncation (`worker/index.js:180,218`). Large saved images and repeated requests can grow storage and memory; no exhaustion/load test was run.

Existing controls include an 8 MB inbound request limit, upstream timeouts, four browser contexts and bounded worker requests. These help but do not bound aggregate account/storage/request growth.

Backup guidance exists in the README, but no restore drill, recovery objectives, deployment monitoring, disk-capacity alarm or production incident procedure was verified. SQLite itself is not a finding; deployment ownership, bounded capacity and recovery need evidence. Workspace databases and browser profiles are not application-encrypted; filesystem access remains sensitive.

**Required:** define expected load, add pagination and bounded resource policies, test overload behavior and restore an isolated backup. Verify production storage/access controls, monitoring and recovery ownership.

##### P6 — Release checks are incomplete and browser smoke is failing

**Certain; release validation blocker.** `node --test tests/browser-smoke.mjs` fails at line 40 while searching for a button named `Reminders`; the implemented button is `Scheduled` (`src/pages/CalendarPage.jsx:57`). Earlier signup/draft steps ran, but later account, editor, mobile and logout checks were not reached. This is a stale test selector, not proof that saving reminders is broken. The tracked smoke test was not edited as part of this audit.

The two extra historical security regressions and the real companion test live under ignored `.work/security-audit/`; `npm test` does not run them. Some equivalent logout/scope coverage is tracked, but real companion and browser workflows are separate checks. No tracked `.github` CI workflow was found. Other external CI services were not inspected.

`git ls-files node_modules` returns **8,430 tracked files** despite the ignore rule; `dist/index.html` and `dist/favicon.svg` are also tracked. Generated dependency contents complicate clean-install/reproducibility review. This is a maintenance/supply-chain hygiene finding, not evidence of malicious dependencies.

**Required:** repair the smoke test against current UI semantics, run it through completion, move important audit/browser regressions into maintained release checks, and validate a clean install/build. Remove tracked generated dependencies through a deliberate repository cleanup. Live Google sign-in, social preparation/submission and AI service operation require separate controlled integration acceptance; mocks cannot establish them.

#### Status of previous security findings

| Previous issue | Current status and evidence |
| --- | --- |
| Tracked secrets and browser artifacts | Current index contains no `.env` or `data/` files; `.work/` contains only the tracked `readonly-check.mjs` helper. Secret/browser artifacts were removed from the current tree. Git history still contains `.env` commits, including `39e4dd5`. Historical credential reuse, remote visibility, session exposure and revocation remain unknown. Prior claims of rotation were not independently reverified in this run. |
| Logout blocked by browser cleanup failure | Fixed in current source. Session deletion precedes cleanup; cookie expiry and warning survive cleanup failure/timeout. Project and audit regressions passed. Third-party social sessions remain separate. |
| Unscoped companion data/editor grants | Fixed in reviewed code and isolated checks. Identity is verified through the authenticated bridge, state is scoped by account and sign-in, editor grants are consumed, and the panel locks on logout/account change. Fresh built-frontend extension check passed. Live editor filling remains unverified. |
| Private Docker build context | Configuration remediation present: deny-by-default `.dockerignore`, explicit COPY inputs and secret/runtime exclusions. Actual context export/build and historical builder cache exposure remain unverified. This fix does not resolve runtime defects in P4. |

Historical secret exposure still needs an owner decision: determine whether old values were used/shared, rotate where applicable, and assess history/cache cleanup. This audit did not print secret values, change credentials or rewrite history.

#### Verified controls

- Authenticated account identity selects workspace databases; workspace-isolation tests pass. Caller-selected workspace paths are not accepted as authorization.
- Salted scrypt passwords, random opaque sessions stored as hashes, browser-bound single-use OAuth state and PKCE are implemented. OAuth testing used mocked provider responses.
- Publishing snapshots and submit intent persist before dispatch. Approval expiry, single-use confirmation, changed-draft rejection, restart recovery and no automatic replay have passing tests.
- Browser IPC uses a restricted environment and bounded requests. Crash tests show login/draft operations remain available after browser-worker failure. This is process isolation, not an OS sandbox.
- Static responses set CSP and frame protections. Reviewed rendering did not reveal a confirmed direct HTML injection exploit; this is not exhaustive XSS assurance.

#### Earlier verification results (before companion and Stage 2 changes)

| Check | Result | Limit |
| --- | --- | --- |
| `npm test` | **50 passed, 0 failed** | Unit/API/mock and disposable-process tests; includes historical simulated adapters. |
| `node --test .work/security-audit/reproduction.test.mjs` | **2 passed** | Assertions now verify corrected logout and signed-out companion rejection. |
| `npm run build` | **Passed** | Large-chunk warning: approximately 638 KB and 1,122 KB minified JS chunks. No performance benchmark. |
| `npm audit --json` | **0 reported vulnerabilities** | Root dependency graph only; does not scan OS images, archived app or unknown vulnerabilities. |
| `node --test tests/browser-workflow.mjs` | **2 passed** | Real Chromium, synthetic X/Instagram pages; no live posting. Run in a combined command with smoke/companion checks. |
| `node --test tests/browser-smoke.mjs` | **Failed** | Stale `Reminders` selector; remainder unverified. |
| `.work/security-audit/companion-current.test.mjs` | **1 passed** | Existing companion check redirected from its historical build directory to fresh `dist/`; logout, signed-out compose rejection and account isolation passed. |
| `node --test .work/security-audit/readiness.test.mjs` | **3 passed reproductions** | Confirms second-service approval expiry, health probe 401, public-host rejection and shared login throttling. Passing means these gaps were reproduced, not fixed. |

The first combined browser run also passed the original companion test against `.work/companion-build`; only the subsequent fresh-`dist/` run is used as evidence for the current frontend. No clean `npm ci`, container run, public deployment, restore drill or live provider test was completed.

#### Release gates

1. Implement and document the hosted architecture and browser interaction model; test real HTTPS-domain access, authentication and tenant isolation.
2. Address hosted authentication/abuse controls and enforce database/job ownership across startup and restart.
3. Produce a tested deployment artifact with supported runtime, dependencies, persistent writable storage and valid health checks.
4. Repair and complete end-to-end checks; add maintained release automation, clean-install verification, load/restore checks and controlled provider acceptance.
5. Close historical credential-exposure questions and establish operational monitoring, backups and account/session lifecycle procedures.

Original audit changes: this report plus ignored disposable audit checks/fixtures. Application source and deployment configuration were not changed in that original review; subsequent companion and Stage 2 source/test changes are recorded above. The build regenerated local assets; its tracked HTML change was restored to the pre-audit revision. No commit or deployment was made.


### Security review references

- [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)

- [OWASP browser storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html)

- [GitHub sensitive-data remediation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

This file replaces READ_ONLY_AUDIT_2026-12-15.md. Original versions remain in Git history. PRODUCTION_READINESS_PLAN.md remains available for implementation context. This five-phase sequence is the consolidated current plan.
