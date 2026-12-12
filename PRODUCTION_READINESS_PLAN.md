# Production readiness priorities

Date: 12 December 2026 (Africa/Nairobi).

Target: hosted production deployment. Updated from the code review and fresh verification of commit `7b73439` on 12 December 2026. `SECURITY_AUDIT.md` contains the earlier detailed audit; the verification below is the latest plan baseline.

**Current verdict: not ready for production.** Companion architecture, Stage 2 hosted authentication controls and Stage 3 single-process storage ownership are implemented and locally verified. Public acceptance, deployment and recovery gates remain open. Fixing Docker alone will not make the application production-ready.

## Earlier verification baseline (before Stage 1/2 implementation)

**Certain** means inspected source/configuration or a reproduced result. **Unverified** means acceptance evidence is still missing; it does not necessarily mean the feature is broken.

| Check | Latest result | Remaining limitation |
| --- | --- | --- |
| `npm test` | 54 passed, 0 failed | Unit/API, mocked-provider and isolated-process coverage; not hosted acceptance. |
| Production build | Passed into `.work/readiness-build` | JavaScript chunks approximately 643 KB and 1,122 KB minified; no performance benchmark. |
| `npm audit --json` | Zero reported vulnerabilities | Root dependency graph only; not a container or comprehensive security scan. |
| `node --test tests/browser-workflow.mjs` | 2 passed | Real Chromium with synthetic intercepted social pages; no live publishing. |
| Browser smoke against fresh build | Original selector failed; disposable copy with `Reminders` changed to `Scheduled` passed completely | The tracked `tests/browser-smoke.mjs` remains unchanged and still needs correction. |
| Publishing ownership reproduction | Confirmed a second service expires the first service's prepared approval | Integrity blocker remains open. |
| Docker health probe reproduction | Unauthenticated request returned 401 | Deployment probe remains invalid. |

Tests used in-memory databases or disposable fixtures. Initial test/build attempts encountered sandbox `spawn EPERM`; approved runs outside that sandbox succeeded. No application source or tracked tests were changed during that baseline verification; the later Stage 1/2 implementation updates below include source and test changes. Disposable smoke helpers only redirected the server to the fresh build and, for the successful diagnostic run, corrected the Calendar selector.

Public deployment, container execution, clean installation, live Google sign-in, live social publishing, live AI service operation, backup restoration and load behavior remain **unverified**. Docker and Podman were unavailable in the review environment.

## 1. Critical — Implement the hosted browser workflow

**Status: partially implemented, 12 December 2026.** The owner selected the user's own browser with the Poppy companion. `POPPY_PUBLISHING_MODE=companion` disables managed-browser API actions and presents manual platform review/submission instructions. A package builder configures the extension for one exact HTTPS studio origin; the source extension retains local development support. Authentication/workspace data stay on the Poppy server; social sessions and final submission stay on the user's device. Existing installations without a mode setting retain the legacy local-browser workflow.

- Selected: users sign in, review the destination/account/media/audience, and submit directly in their own platform tabs. The companion opens tabs and fills explicitly selected empty editors. It does not verify manual publication or dispatch reminders.
- Implemented: explicit companion mode, backend managed-browser guards, mode-aware interface and origin-specific extension packaging.
- Remaining: public access/authentication acceptance (priority 2), deployment packaging/distribution, and a controlled hosted end-to-end acceptance check. No hosted backend or live social publication was verified.

**Verification:** 56 unit/API tests passed; production build passed into `.work/companion-build-current`; real Chromium synthetic HTTPS extension test passed for session checks, logout locking, account isolation and wrong-port rejection; companion UI test passed against the fresh build and isolated in-memory API. Stage 2 now implements explicit hosted access configuration, but public deployment and hosted acceptance remain unverified, so this gate is not complete.

**Completion gate:** a hosted user can securely sign in, prepare content, review the actual destination and approve publication through the chosen architecture.

## 2. Critical — Secure public access and authentication

**Status: code implemented and locally verified, 12 December 2026; public-deployment acceptance remains open.** Hosted mode requires an exact `POPPY_PUBLIC_ORIGIN`, explicit `POPPY_TRUSTED_PROXIES`, and companion publishing. `POPPY_HOST` configures binding; local mode still defaults to loopback.

- Implemented: exact HTTPS origin validation, startup configuration checks, and one TLS-terminating proxy with exact socket-IP trust. The proxy must overwrite Host, X-Forwarded-Proto and X-Forwarded-For; ambiguous forwarding chains and direct untrusted peers are rejected.
- Implemented: Secure session/OAuth cookies and HSTS responses in hosted mode. State-changing requests require matching Origin or Referer; foreign/null origins and cross-site writes are rejected.
- Verified: client/account login limits use the validated forwarded client IP. The running-server regression proves one client's blocked login does not block another client or another account's remaining quota. Counters remain bounded and process-local, with Retry-After; shared counters are required before multiple API processes are supported.
- Verified: hosted password sign-in/logout, workspace isolation, mocked Google PKCE/state/replay handling, and authenticated AI routing. Real Google sign-in remains unverified.

**Verification:** 63 unit/API/process tests passed, including seven new hosted regressions. Production build passed into `.work/stage2-build` with the existing large-chunk warning. Real Chromium against the fresh build on an intercepted synthetic HTTPS origin passed sign-in, Secure/HttpOnly/SameSite cookie checks, companion controls, draft saving and logout. The separate running-server check exercised the actual HTTP adapter with synthetic proxy headers. Tests used in-memory databases or disposable fixtures. Initial sandbox process spawning failed with EPERM; approved runs completed.

**Remaining:** configure the real domain, TLS proxy and network restrictions; repeat authentication, origin/proxy spoofing, client throttling and tenant-isolation acceptance through that deployment. Public DNS/certificates/proxy operation and live OAuth were not verified. No public deployment, existing `.env` change or account-data migration was performed.

**Completion gate:** public-domain access works securely, one client's failed logins cannot block every user, and users cannot access another workspace. Local checks do not close this public acceptance gate.

## 3. High — Protect publishing state from concurrent servers

**Status: implemented and verified for one API process per local data directory, 12 December 2026.** The API acquires a dedicated SQLite exclusive ownership lock before listening or opening workspace databases. A competing process exits with a clear error before recovery can touch another process's jobs. Database access also acquires ownership when called outside the HTTP entry point. The same-process reproduction is fixed: multiple publishing-service objects share initialization for each cached database connection.

- Implemented: ownership held until process exit, including HTTP/browser-worker shutdown drain. The lock file is never deleted or reclaimed using a timer/PID; process death releases the OS lock.
- Implemented: occupied ports fail startup in both local and hosted modes. No automatic fallback port is selected.
- Implemented: optional `POPPY_DATA_DIR`, defaulting to the existing project `data/` folder. No existing data was moved or migrated.
- Verified: simultaneous startup admits one server; competing servers preserve prepared approvals and active submissions; forced exit permits restart; unused approvals expire and interrupted submissions become `submission_unknown` without replay. Graceful shutdown retains ownership until an in-flight API request completes.

**Verification:** all **67 unit/API/process tests passed**, including four new ownership regressions and the corrected same-process recovery regression. Disk-backed tests used disposable directories and synthetic publishing workers; existing account data and live social platforms were not used. No frontend changes were made, so a new frontend build was not required.

**Deployment constraint:** one API process per data directory on a local filesystem supporting SQLite locks. Shared/network filesystems, multi-host deployments and distributed job ownership are not supported. Verify the selected container volume's lock behavior during Stage 4. Older servers without this lock must be stopped before upgrading; the lock cannot coordinate with code that does not acquire it.

**Completion gate:** satisfied in the tested single-process/local-filesystem architecture: startup and recovery cannot invalidate another running instance's work or replay a submission. This is not evidence of live social publication or container-volume acceptance.

## 4. High — Produce a working deployment artifact

**Status: open.** The Dockerfile uses Node 20 while the project recommends Node 24. Production-only installation omits Playwright, which is currently supplied through a development dependency. Chromium/system dependencies and browser interaction are not provisioned. The configured health URL returns 401 without authentication, and `curl` is not explicitly installed. Binding is now configurable in hosted mode; actual proxy/container networking remains unverified. Non-root storage permissions and browser-profile persistence remain unverified.

- Update the Docker runtime to a supported version and include required runtime dependencies.
- Provision persistent writable storage with appropriate non-root permissions.
- Correct health checks and verify network access through the intended deployment topology.
- Install browser dependencies and provide an interaction path if required by the architecture selected in step 1.

**Completion gate:** the actual container builds, starts, reports health correctly, shuts down safely and retains required data across restart.

## 5. High — Establish data and account recovery

**Status: open.** Current-session logout/revocation has passing tests. Password recovery/change and a user-facing all-sessions revocation interface are absent. Backup restoration and historical credential remediation have not been independently verified.

- Implement backups and verify restoration into an isolated environment.
- Define recovery objectives and operational ownership.
- Implement password recovery/change and all-sessions revocation, preserving working current-session logout.
- Define and test email verification before treating password-registration email addresses as verified identities.
- Assess historical committed secrets immediately. If any remain valid in a deployed or shared environment, rotate them before further deployment work.
- Assess historical repository and builder-cache exposure where applicable.

**Completion gate:** a restore drill succeeds, users have a tested account-recovery path, sessions can be revoked, and historical credential exposure has been assessed and addressed.

## 6. High — Complete release validation

**Status: partially verified locally; hosted acceptance remains open.** All 54 unit/API tests and both synthetic Chromium publishing tests pass. The full fresh-build smoke workflow passes after a selector correction in a disposable copy. No tracked `.github` CI workflow was found; external CI was not inspected.

- Change the tracked smoke test's Calendar button selector from `Reminders` to `Scheduled`, then rerun that maintained test against a fresh build.
- Maintain automated security regressions and browser checks as release checks.
- Add CI/release automation for clean installation, unit/API tests, production build and synthetic browser checks. Include important companion/security regressions currently held in ignored audit fixtures; update obsolete assertions before adopting them.
- Verify real Google sign-in and the chosen publishing workflow using controlled accounts.
- Verify the optional AI service if it is enabled in the release.
- Keep synthetic test results distinct from live integration acceptance.

**Completion gate:** complete end-to-end checks and controlled provider integration checks pass against the deployment candidate.

## 7. Medium — Bound resource use and add monitoring

**Status: open.** CRUD lists return all rows, workspace database connections are cached without eviction, and AI responses are buffered before truncation. Existing request-size limits, browser-capacity limits and worker deadlines do not bound aggregate usage.

- Add pagination, storage/request quotas and bounded database connections.
- Limit AI response sizes and concurrent resource use.
- Monitor errors, disk space, worker failures and unresolved publishing attempts.
- Test expected load and overload behavior.

**Completion gate:** capacity limits are documented and tested, overload fails predictably, and operators receive actionable failure alerts.

## 8. Lower — Clean up repository and frontend delivery

**Status: open.** Git still tracks 8,430 files under `node_modules`. The production build succeeds but reports large chunks. Clean-install reproducibility remains unverified.

- Remove tracked generated dependencies through a deliberate repository cleanup.
- Verify clean installation and reproducible builds.
- Reduce oversized frontend bundles where practical.
- Align the README with the implemented hosted architecture and supported workflows.

**Completion gate:** a clean checkout can be installed and built reliably, and documentation accurately describes deployment and operation.

## Release gate

**Execution order:** decide and document the browser ownership/interaction model first. Implement public access/authentication and exclusive data-directory ownership, then produce and test the deployment artifact. Recovery, credential-exposure assessment and maintained test corrections can proceed alongside that work. Finish with controlled provider acceptance, restore/load drills and operational checks against the release candidate.

Complete priorities 1–6 and establish the capacity controls in priority 7 before onboarding production users. Clean-install/build verification is also required through priority 6; generated-file cleanup and bundle optimization in priority 8 should not displace security, integrity and recovery work. Passing local and synthetic tests does not clear hosted release gates.

This document is a plan, not evidence that remediation has been completed. Record implementation and verification results in `SECURITY_AUDIT.md` as each gate is satisfied.
