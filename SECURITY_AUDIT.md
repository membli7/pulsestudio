# Poppy security audit and production readiness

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

**Still open:** public backend access, HTTPS cookies/proxy policy, extension distribution, live social sign-in/editor filling/submission, and hosted acceptance. These changes partially address P1; they do not close its release gate or the remaining findings below. No public deployment or real social post was made.

### P1 — Hosted access and companion integration are not implemented

**Certain; deployment blocker.** `scripts/start-local-server.mjs:133` binds to `127.0.0.1`. `src/localApi.js:44-48` rejects non-loopback hosts and allows only the request origin plus two local development origins. An isolated request to `https://poppy.example.test/api/auth/config` returns **403**. The request adapter constructs HTTP URLs from the Host header and has no explicit trusted-proxy/public-origin configuration.

`worker/index.js` also rejects public API hosts. `wrangler.jsonc` points to that worker, which does not implement the Node authentication/workspace database service. Deploying those assets is not a complete backend deployment.

`extension/manifest.json`, `extension/bridge.js:1` and `extension/worker.js:1-14` restrict the companion to `http://127.0.0.1:8787`. The browser worker launches headed Chromium on the server (`src/posting/browserWorkflow.js:19-20`); hosted users have no implemented remote interface for signing in and reviewing that browser. Host binding changes alone cannot provide that workflow.

**Required:** define the hosted topology, public HTTPS origin, trusted proxy behavior and browser ownership model. Implement exact production origin checks, hosted companion integration and either a secure interactive browser delivery mechanism or a different supported publishing integration. Update the README to the implemented hosted architecture when that work is complete. Do not merely remove origin checks.

### P2 — Authentication controls assume one local installation

**Partially remediated, 12 December 2026 (working-tree changes after the reviewed commit).** The original process-wide login bucket has been replaced by `src/auth/loginLimiter.js`: 20 attempts per client/account and 100 per client per minute. Counter storage is capped at 20,000 entries and throttled responses include `Retry-After`. The active Node server supplies the socket peer address; request forwarding headers cannot override it. Regressions verify that a blocked account does not consume other accounts' remaining quota, a separate client is unaffected, rotating accounts encounters the client limit, and counters expire without unbounded growth. All **54 unit/API tests pass** after this change.

**Remaining hosted availability risk:** counters are still process-local and reset on restart. Behind a reverse proxy, clients currently share the proxy socket address until a trusted-proxy policy is implemented. Distributed counters, deployment-specific limits and overload testing remain necessary before hosted release. At counter capacity, new identities are denied until entries expire; this bounded-memory fallback is not proof of resistance to distributed denial of service.

**Certain; medium hosted session-hardening gap.** The session and OAuth cookies lack `Secure` (`src/localApi.js:13,58`). HttpOnly and SameSite=Lax are present, but HTTPS-only cookie delivery is not enforced by the application. TLS termination and HSTS were not inspected in any deployed environment. This is not a demonstrated network interception attack.

Password recovery, password changes and an all-sessions revocation interface are absent from the reviewed active API. Password registration treats email as an unverified identifier, as the current README acknowledges. These are lifecycle gaps, not evidence that password authentication can be bypassed.

**Required:** shared, bounded abuse controls appropriate to account and client identity, trusted proxy handling, HTTPS-only cookies and tested CSRF/origin behavior. Define account recovery, identity verification and session revocation before offering hosted accounts.

### P3 — Multiple API instances can mutate each other's publishing state

**Certain; medium integrity/availability risk.** `scripts/start-local-server.mjs:172-175` starts on another port when the default port is occupied. There is no data-directory ownership lock. `src/posting/publishingJobs.js:8-23` treats every newly initialized service as a restart and expires prepared jobs or marks submitting jobs unknown.

An isolated reproduction created a prepared approval with one `PublishingJobs` instance, then read history through a second instance against the same database. The first instance's approval changed to **expired**. This demonstrates recovery interference; it does not demonstrate duplicate live publication. Browser profile locks and in-memory worker locks do not establish API-wide ownership.

**Required:** enforce exclusive ownership of each data directory for a single-instance deployment, or implement durable worker/job ownership and coordinated recovery for multiple instances. Verify concurrent startup, rolling restart and active-submission behavior before scaling.

### P4 — Docker image is not a verified production runtime

**Certain configuration defects:**

- Both stages use `node:20-slim`, while the project recommends Node 24. Node 20 is end-of-life as of this audit; see the [official release schedule](https://github.com/nodejs/Release#release-schedule).
- Runtime installation uses `npm ci --omit=dev`, but `playwright` is supplied through the development dependency `@playwright/test`. `npm ls playwright --omit=dev` returns an empty tree. The active browser worker dynamically imports `playwright`.
- Chromium installation, browser system dependencies and a usable hosted display/review path are absent. [Playwright's Docker documentation](https://playwright.dev/docs/docker) identifies the browser and system dependency requirements.
- The health check calls `/api/default/health` without authentication. The active API returns **401**, reproduced in isolation. `curl` is not explicitly installed in this Dockerfile either.
- Loopback binding inside a container does not provide normal access through published container ports.
- The Dockerfile does not explicitly create and assign ownership of `/app/data` and `/app/.work` before switching to `USER app`. The browser profiles also lack a declared persistence volume. **Likely:** permission/persistence failures under a conventional deployment; actual volume configuration was not available to test.

**Required:** use a supported runtime, declare runtime browser dependencies, provide a suitable browser architecture, provision writable persistent storage and implement an appropriate health probe. Build and start the actual image, check health/restart behavior, and verify volume permissions under its non-root user. Docker and Podman were unavailable; no container build or image vulnerability scan was performed.

### P5 — Hosted resource limits and recovery evidence are incomplete

**Certain source gaps; medium availability risk when publicly exposed.** Authentication is rate-limited globally, but authenticated CRUD/AI operations have no per-user quotas or general request limiter in the active API. Posts/ideas/channels list endpoints fetch every row (`src/localApi.js:216-218`), and `src/db.js:41-50,127` caches workspace connections without eviction. AI responses are fully buffered before output truncation (`worker/index.js:180,218`). Large saved images and repeated requests can grow storage and memory; no exhaustion/load test was run.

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

## Fresh verification results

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

Audit changes: this report plus ignored disposable audit checks/fixtures. Application source and deployment configuration were not changed. The build regenerated local assets; its tracked HTML change was restored to the pre-audit revision. No commit or deployment was made.
