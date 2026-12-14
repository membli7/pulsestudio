# Poppy security audit and production readiness

## Follow-up on 14 December 2026

**Hosted release remains on hold.** The findings below describe the earlier reviewed revision. See [the current readiness plan](PRODUCTION_READINESS_PLAN.md) for outstanding work.

- P1–P3 now have a hosted companion model, trusted proxy validation, HTTPS cookies and exclusive SQLite ownership. The container rejected a competing owner. Actual public traffic and provider acceptance are outstanding.
- P4 passed a local Node 24 Docker build and rehearsal under Ubuntu WSL. The non-root process served assets and the API to a simulated proxy peer, passed its internal probe and preserved an account and draft across container replacement.
- P2/P5 recovery now includes password changes, hashed single-use recovery codes, revoking all sessions and offline SQLite snapshots. A disposable two-database restore passed. Password-registration email ownership and off-host recovery remain open.
- P5 now includes paged summaries, a bounded hosted SQLite pool, workspace storage and traffic limits, AI stream and concurrency limits, disk monitoring and structured warnings. The running server recovered from saturation. Docker logs recorded quota exhaustion. Confirm notification delivery and sustained workload behavior on the target host.
- P6 passed 79 release checks and a separate loopback TLS test. The latter used an ephemeral certificate, real Nginx, the Docker API, a built UI and the packaged extension. It covered cookie flags, HSTS, caption and reply isolation, logout, a second account and attachment handling. Git tracks no root node_modules or dist files. Windows and Docker outputs matched across 17 frontend files. Remote CI execution and live integrations remain unverified.
- Local recovery now checks offline ownership, rejects corrupt snapshots and protects incomplete outputs. Docker repeated the restore drill and verified the persistent local alert journal. The current scope is localhost. Public certificate trust, off-host backup protection and external alert receipt remain unverified.
- A limited comparison of credential-like fields from root `.env` revisions `39e4dd5` and `6448846` found no exact match in local configuration. Provider revocation, deployment secrets and builder caches were outside that comparison.

## Historical audit

Date: 12 December 2026 (Africa/Nairobi). Reviewed commit: `f7bd110`.

## Verdict

**NO-GO for hosted production.** Hosted use is the intended target confirmed by the owner during this audit. The repository's existing local-only README describes current implementation constraints, not the intended product scope. Those constraints are release blockers. Passing local tests does not establish hosted readiness.

No critical exploit was confirmed. The prior logout and companion isolation defects are fixed in the reviewed code, and Docker context exclusions have improved. Public deployment, container operation, real provider integration, restore capability and complete end-to-end behavior remain unverified or blocked. This report supersedes the earlier audit's contradictory open/fixed statements.

Evidence labels: **Certain** means inspected code/configuration or a reproducible observation; **Likely** means an inference that still needs deployment verification; **Unknown** means not tested. Severity below considers the intended hosted deployment; findings conditional on exposing the API are identified explicitly.

## Scope and method

Reviewed the active Node entry point, API authentication/authorization, SQLite storage, browser-worker IPC, publishing journal and approvals, companion worker/bridge/panel, optional AI proxy, frontend integration, package manifests, Git tracking, Docker and Wrangler configuration. Historical Express routes and the archived application are not the active Node server and were not comprehensively audited.

Tests used in-memory workspace databases or disposable fixtures. Browser posting used intercepted synthetic pages, never real social accounts. Node version: `v24.20.0`. Initial test/build attempts hit sandbox `spawn EPERM`; approved execution outside that sandbox completed. No deployment, real posting, credential rotation, history rewrite or production data migration was performed.

## Open findings and release blockers

### Implementation update: companion architecture (12 December 2026)

**Certain:** the owner selected the user's own browser/companion. Explicit `POPPY_PUBLISHING_MODE=companion` now rejects managed-browser status/open/prepare/confirm/close routes and skips worker cleanup on logout/account removal. Authentication responses carry the mode so the composer and settings omit managed-browser controls. Invalid configured modes fail startup; unset mode preserves legacy local behavior. Existing environment files and profiles were not changed.

The extension package builder accepts one HTTPS studio origin (or the fixed local development origin), includes only listed extension assets and rejects wildcard/credential/path/query/fragment configuration. Chrome hostname permissions are paired with exact runtime origin checks, including port. Social cookies stay in the user's browser; final approval is the user's click in the actual platform tab. No automatic or independently verified publication is claimed.

**Verified:** all 56 unit/API tests passed, including companion API guards and package validation. Fresh production build passed into `.work/companion-build-current` with the existing large-chunk warning. A real Chromium test using intercepted HTTPS pages passed session verification, wrong-port rejection, logout locking and second-account isolation. A separate Chromium test against the fresh build/in-memory API passed companion-mode settings/composer controls and draft saving. Initial sandbox attempts could not spawn processes; approved execution completed. The existing VM-based companion regression was updated to load the shared extension configuration.

**Update:** public backend access configuration and HTTPS cookie/proxy policy are now implemented under P2 below. Extension distribution, live social sign-in/editor filling/submission, and hosted acceptance remain open. These changes partially address P1; they do not close its release gate or the remaining findings below. No public deployment or real social post was made.

### P1 — Hosted access and companion acceptance remain incomplete

**Certain:** the companion architecture and configurable hosted Node access are implemented. `src/auth/hosting.js` validates an exact public HTTPS origin, explicit proxy IPs and companion mode at startup. `scripts/start-local-server.mjs` enforces the proxy policy before serving API or static requests. It supports configurable binding and refuses port fallback in hosted mode. The origin-specific companion package is available; final platform review/submission stays in the user's own browser.

The standalone Cloudflare worker remains local-only and does not implement the authenticated Node backend. Extension distribution, deployment packaging, real social editor/sign-in/submission and public-domain acceptance remain unverified.

**Required:** configure and verify the actual TLS proxy, public origin and network restrictions; complete hosted companion acceptance. See the current README for the one-proxy configuration contract. Merely setting a bind address does not establish readiness.

### P2 — Hosted authentication implemented; deployment acceptance remains open

**Certain; implementation update, 12 December 2026:** hosted session and OAuth cookies now have Secure in addition to HttpOnly and SameSite=Lax. Hosted responses set HSTS. API writes require exact-origin Origin or Referer evidence, with cross-site writes rejected. Hosted Google configuration rejects missing credentials or a callback different from the public origin's `/api/auth/google/callback`.

Only explicitly configured proxy socket IPs can forward hosted requests. Host must match the public origin, X-Forwarded-Proto must be HTTPS, and X-Forwarded-For must contain exactly one literal client IP. The proxy must overwrite these headers from trusted connection information; append-style chains are rejected. Incoming Forwarded/X-Forwarded-Host headers cannot choose the origin or client identity. Local mode continues to ignore forwarding headers.

The existing limiter allows 20 attempts per client/account and 100 per client per minute, with 20,000 maximum entries and Retry-After. A running-server regression verifies that a throttled client/account does not consume another client's quota or the remaining quota of another account. **Remaining:** limits are process-local and reset on restart; shared counters are necessary before deploying multiple API processes. Multi-hop proxies/CDNs are not supported by this policy. Distributed abuse and overload resistance have not been established.

**Fresh verification:** all **63 unit/API/process tests passed**, including seven hosted regressions for unsafe configuration, proxy/header spoofing, CSRF, secure sessions, tenant isolation, mocked OAuth and authenticated AI. A production build into `.work/stage2-build` passed with the existing large-chunk warning. A real Chromium test on an intercepted synthetic HTTPS origin passed Secure/HttpOnly/SameSite cookie checks, sign-in, companion controls, draft saving and logout against that build. The separate running-server test used synthetic proxy headers over loopback HTTP. Tests used memory databases/disposable fixtures; initial sandbox EPERM was resolved by approved execution outside process restrictions.

**Not verified:** actual public DNS, TLS certificates, proxy configuration/network isolation, public authentication/tenant isolation and live Google sign-in. No public deployment, existing `.env` edit, account-data migration or credential change was performed. Stage 2's implementation is locally verified; its public acceptance gate is still open.

Password recovery/change, email verification and an all-sessions revocation interface remain Stage 5 work. They are not added by these hosted transport/authentication changes.

### P3 — Single-process data ownership implemented and verified

**Remediated for the supported single-process/local-filesystem architecture, 12 December 2026.** `src/storage/ownership.js` holds an exclusive SQLite transaction on a dedicated `.poppy-owner.sqlite` file for the API process lifetime. Startup acquires it before listening; `getDb` also acquires it before opening disk-backed workspace databases. Another API process using that directory fails before recovery or request handling. Neither lock-file deletion nor PID/timeout-based takeover is used.

The original same-process reproduction is also fixed: `PublishingJobs` initialization is shared across service objects using the cached connection. Only the first initialization runs recovery. The server no longer falls back to another port, in either mode. Shutdown stops accepting connections and keeps ownership while HTTP requests and the browser worker drain, with a 15-second forced-exit deadline. Interrupted durable submit intent remains subject to the existing unknown-outcome/no-replay recovery policy.

**Fresh verification:** all **67 unit/API/process tests passed**. Four new disk-backed process regressions cover simultaneous startup, contention during prepared/active jobs, forced-exit recovery, occupied-port failure, ownership transfer and graceful shutdown with a pending API request. Recovery expires unused approvals and marks an interrupted submission `submission_unknown` with one recorded attempt and zero new dispatches. A maintained regression verifies that another service object cannot recover live jobs in the same process. Tests used disposable data directories and synthetic workers; no real account data or social platform was changed.

**Limits:** one API process per directory on a local filesystem with working SQLite locks. Actual container-volume behavior remains Stage 4 acceptance work; shared/network filesystems and multi-host/distributed operation are unsupported. Stop pre-upgrade servers before starting this version, since older code does not participate in the ownership protocol. `POPPY_DATA_DIR` selects a directory without moving or migrating existing data. No deployment was performed.

### P4 — Docker image is not a verified production runtime

**Certain configuration defects:**

- Both stages use `node:20-slim`, while the project recommends Node 24. Node 20 is end-of-life as of this audit; see the [official release schedule](https://github.com/nodejs/Release#release-schedule).
- Runtime installation uses `npm ci --omit=dev`, but `playwright` is supplied through the development dependency `@playwright/test`. `npm ls playwright --omit=dev` returns an empty tree. The active browser worker dynamically imports `playwright`.
- Chromium installation, browser system dependencies and a usable hosted display/review path are absent. [Playwright's Docker documentation](https://playwright.dev/docs/docker) identifies the browser and system dependency requirements.
- The health check calls `/api/default/health` without authentication. The active API returns **401**, reproduced in isolation. `curl` is not explicitly installed in this Dockerfile either.
- Hosted binding is now configurable with `POPPY_HOST`; actual container/proxy networking remains unverified.
- The Dockerfile does not explicitly create and assign ownership of `/app/data` and `/app/.work` before switching to `USER app`. The browser profiles also lack a declared persistence volume. **Likely:** permission/persistence failures under a conventional deployment; actual volume configuration was not available to test.

**Required:** use a supported runtime, declare runtime browser dependencies, provide a suitable browser architecture, provision writable persistent storage and implement an appropriate health probe. Build and start the actual image, check health/restart behavior, and verify volume permissions under its non-root user. Docker and Podman were unavailable; no container build or image vulnerability scan was performed.

### P5 — Hosted resource limits and recovery evidence are incomplete

**Certain source gaps; medium availability risk when publicly exposed.** Authentication has bounded per-client/account limits, but authenticated CRUD/AI operations have no per-user quotas or general request limiter in the active API. Posts/ideas/channels list endpoints fetch every row (`src/localApi.js:216-218`), and `src/db.js:41-50,127` caches workspace connections without eviction. AI responses are fully buffered before output truncation (`worker/index.js:180,218`). Large saved images and repeated requests can grow storage and memory; no exhaustion/load test was run.

Existing controls include an 8 MB inbound request limit, upstream timeouts, four browser contexts and bounded worker requests. These help but do not bound aggregate account/storage/request growth.

Backup guidance exists in the README, but no restore drill, recovery objectives, deployment monitoring, disk-capacity alarm or production incident procedure was verified. SQLite itself is not a finding; deployment ownership, bounded capacity and recovery need evidence. Workspace databases and browser profiles are not application-encrypted; filesystem access remains sensitive.

**Required:** define expected load, add pagination and bounded resource policies, test overload behavior and restore an isolated backup. Verify production storage/access controls, monitoring and recovery ownership.

### P6 — Release checks are incomplete and browser smoke is failing

**Certain; release validation blocker.** `node --test tests/browser-smoke.mjs` fails at line 40 while searching for a button named `Reminders`; the implemented button is `Scheduled` (`src/pages/CalendarPage.jsx:57`). Earlier signup/draft steps ran, but later account, editor, mobile and logout checks were not reached. This is a stale test selector, not proof that saving reminders is broken. The tracked smoke test was not edited as part of this audit.

The two extra historical security regressions and the real companion test live under ignored `.work/security-audit/`; `npm test` does not run them. Some equivalent logout/scope coverage is tracked, but real companion and browser workflows are separate checks. No tracked `.github` CI workflow was found. Other external CI services were not inspected.

`git ls-files node_modules` returns **8,430 tracked files** despite the ignore rule; `dist/index.html` and `dist/favicon.svg` are also tracked. Generated dependency contents complicate clean-install/reproducibility review. This is a maintenance/supply-chain hygiene finding, not evidence of malicious dependencies.

**Required:** repair the smoke test against current UI semantics, run it through completion, move important audit/browser regressions into maintained release checks, and validate a clean install/build. Remove tracked generated dependencies through a deliberate repository cleanup. Live Google sign-in, social preparation/submission and AI service operation require separate controlled integration acceptance; mocks cannot establish them.

## Status of previous security findings

| Previous issue | Current status and evidence |
| --- | --- |
| Tracked secrets and browser artifacts | Current index contains no `.env` or `data/` files; `.work/` contains only the tracked `readonly-check.mjs` helper. Secret/browser artifacts were removed from the current tree. Git history still contains `.env` commits, including `39e4dd5`. Historical credential reuse, remote visibility, session exposure and revocation remain unknown. Prior claims of rotation were not independently reverified in this run. |
| Logout blocked by browser cleanup failure | Fixed in current source. Session deletion precedes cleanup; cookie expiry and warning survive cleanup failure/timeout. Project and audit regressions passed. Third-party social sessions remain separate. |
| Unscoped companion data/editor grants | Fixed in reviewed code and isolated checks. Identity is verified through the authenticated bridge, state is scoped by account and sign-in, editor grants are consumed, and the panel locks on logout/account change. Fresh built-frontend extension check passed. Live editor filling remains unverified. |
| Private Docker build context | Configuration remediation present: deny-by-default `.dockerignore`, explicit COPY inputs and secret/runtime exclusions. Actual context export/build and historical builder cache exposure remain unverified. This fix does not resolve runtime defects in P4. |

Historical secret exposure still needs an owner decision: determine whether old values were used/shared, rotate where applicable, and assess history/cache cleanup. This audit did not print secret values, change credentials or rewrite history.

## Verified controls

- Authenticated account identity selects workspace databases; workspace-isolation tests pass. Caller-selected workspace paths are not accepted as authorization.
- Salted scrypt passwords, random opaque sessions stored as hashes, browser-bound single-use OAuth state and PKCE are implemented. OAuth testing used mocked provider responses.
- Publishing snapshots and submit intent persist before dispatch. Approval expiry, single-use confirmation, changed-draft rejection, restart recovery and no automatic replay have passing tests.
- Browser IPC uses a restricted environment and bounded requests. Crash tests show login/draft operations remain available after browser-worker failure. This is process isolation, not an OS sandbox.
- Static responses set CSP and frame protections. Reviewed rendering did not reveal a confirmed direct HTML injection exploit; this is not exhaustive XSS assurance.

## Earlier verification results (before companion and Stage 2 changes)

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

## Release gates

1. Implement and document the hosted architecture and browser interaction model; test real HTTPS-domain access, authentication and tenant isolation.
2. Address hosted authentication/abuse controls and enforce database/job ownership across startup and restart.
3. Produce a tested deployment artifact with supported runtime, dependencies, persistent writable storage and valid health checks.
4. Repair and complete end-to-end checks; add maintained release automation, clean-install verification, load/restore checks and controlled provider acceptance.
5. Close historical credential-exposure questions and establish operational monitoring, backups and account/session lifecycle procedures.

Original audit changes: this report plus ignored disposable audit checks/fixtures. Application source and deployment configuration were not changed in that original review; subsequent companion and Stage 2 source/test changes are recorded above. The build regenerated local assets; its tracked HTML change was restored to the pre-audit revision. No commit or deployment was made.
