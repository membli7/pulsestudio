# Production readiness priorities

Updated 14 December 2026 (Africa/Nairobi). The current scope is localhost. Hosted production remains a future target.

**Production remains on hold.** Stages 1–3 have local implementation coverage. Stage 4 passed on Ubuntu Docker through WSL. Stages 5–7 have working local checks. Stage 8 passed locally. Public HTTPS, live providers, operational recovery, target-host capacity and operator alert delivery still require evidence.

## Current verification baseline

| Check | Result on 14 December |
| --- | --- |
| Clean installation and build | Isolated npm ci and Vite build passed. The editor dependency produced a styled-components peer warning. The largest JavaScript chunk is 336 KB minified. All 17 frontend files matched by SHA-256 across Windows and Linux Docker. |
| Automated checks | 79 checks passed in the main release command. A separate Chromium test passed against the real localhost HTTPS stack. |
| Container | Node 24 image built, ran as non-root and passed the internal health probe. A real Nginx container terminated TLS on loopback, forwarded to the private API and blocked public access to the internal health route. |
| Storage | A competing server failed to acquire ownership. Clean shutdown and recreation preserved sign-in capability and a saved draft. |
| Recovery | Backed up two disposable databases and restored them to a separate volume. Verified login and draft contents. Browser testing also verified a single-use password reset with the draft preserved. |
| External acceptance | Deferred while the target is localhost. Public DNS, production certificates and proxy settings, Google sign-in, social platform interaction, AI availability and remote CI remain unverified. |


## 1. Critical — Implement the hosted browser workflow

**Status: partially implemented, 12 December 2026.** The owner selected the user's own browser with the Poppy companion. `POPPY_PUBLISHING_MODE=companion` disables managed-browser API actions and presents manual platform review/submission instructions. A package builder configures the extension for one exact HTTPS studio origin; the source extension retains local development support. Authentication/workspace data stay on the Poppy server; social sessions and final submission stay on the user's device. Existing installations without a mode setting retain the legacy local-browser workflow.

- Selected: users sign in, review the destination/account/media/audience, and submit directly in their own platform tabs. The companion opens tabs and fills explicitly selected empty editors. It does not verify manual publication or dispatch reminders.
- Implemented: explicit companion mode, backend managed-browser guards, mode-aware interface and origin-specific extension packaging.
- Local acceptance passed with the packaged extension, built studio, Nginx and real API. The test verified caption transfer, private reply locking on logout, rejection of signed-out composition and a clean second workspace. Browser traffic to social sites was blocked. The default local companion ZIP was checked for its manifest, files and origin. Public distribution and live platform acceptance remain deferred.

**Verification:** 56 unit/API tests passed; production build passed into `.work/companion-build-current`; real Chromium synthetic HTTPS extension test passed for session checks, logout locking, account isolation and wrong-port rejection; companion UI test passed against the fresh build and isolated in-memory API. Stage 2 now implements explicit hosted access configuration, but public deployment and hosted acceptance remain unverified, so this gate is not complete.

**Completion gate:** a hosted user can securely sign in, prepare content, review the actual destination and approve publication through the chosen architecture.

## 2. Critical — Secure public access and authentication

**Status: code implemented and locally verified, 12 December 2026; public-deployment acceptance remains open.** Hosted mode requires an exact `POPPY_PUBLIC_ORIGIN`, explicit `POPPY_TRUSTED_PROXIES`, and companion publishing. `POPPY_HOST` configures binding; local mode still defaults to loopback.

- Implemented: exact HTTPS origin validation, startup configuration checks, and one TLS-terminating proxy with exact socket-IP trust. The proxy must overwrite Host, X-Forwarded-Proto and X-Forwarded-For; ambiguous forwarding chains and direct untrusted peers are rejected.
- Implemented: Secure session/OAuth cookies and HSTS responses in hosted mode. State-changing requests require matching Origin or Referer; foreign/null origins and cross-site writes are rejected.
- Verified: client/account login limits use the validated forwarded client IP. The running-server regression proves one client's blocked login does not block another client or another account's remaining quota. Counters remain bounded and process-local, with Retry-After; shared counters are required before multiple API processes are supported.
- Verified: hosted password sign-in/logout, workspace isolation, mocked Google PKCE/state/replay handling, and authenticated AI routing. Real Google sign-in remains unverified.

**Verification:** 63 unit/API/process tests passed, including seven new hosted regressions. Production build passed into `.work/stage2-build` with the existing large-chunk warning. Real Chromium against the fresh build on an intercepted synthetic HTTPS origin passed sign-in, Secure/HttpOnly/SameSite cookie checks, companion controls, draft saving and logout. The separate running-server check exercised the actual HTTP adapter with synthetic proxy headers. Tests used in-memory databases or disposable fixtures. Initial sandbox process spawning failed with EPERM; approved runs completed.

**Local acceptance passed.** The disposable loopback HTTPS rehearsal verified the certificate, HSTS, Secure and HttpOnly session cookie with SameSite=Lax, signup, draft saving, logout and workspace isolation. Repeat on the eventual public domain with the production certificate, proxy controls, network restrictions and provider configuration.

**Completion gate:** public-domain access works securely, one client's failed logins cannot block every user, and users cannot access another workspace. Local checks do not close this public acceptance gate.

## 3. High — Protect publishing state from concurrent servers

**Status: implemented and verified for one API process per local data directory, 12 December 2026.** The API acquires a dedicated SQLite exclusive ownership lock before listening or opening workspace databases. A competing process exits with a clear error before recovery can touch another process's jobs. Database access also acquires ownership when called outside the HTTP entry point. The same-process reproduction is fixed: multiple publishing-service objects share initialization for each cached database connection.

- Implemented: ownership held until process exit, including HTTP/browser-worker shutdown drain. The lock file is never deleted or reclaimed using a timer/PID; process death releases the OS lock.
- Implemented: occupied ports fail startup in both local and hosted modes. No automatic fallback port is selected.
- Implemented: optional `POPPY_DATA_DIR`, defaulting to the existing project `data/` folder. No existing data was moved or migrated.
- Verified: simultaneous startup admits one server; competing servers preserve prepared approvals and active submissions; forced exit permits restart; unused approvals expire and interrupted submissions become `submission_unknown` without replay. Graceful shutdown retains ownership until an in-flight API request completes.

**Verification:** all **67 unit/API/process tests passed**, including four new ownership regressions and the corrected same-process recovery regression. Disk-backed tests used disposable directories and synthetic publishing workers; existing account data and live social platforms were not used. No frontend changes were made, so a new frontend build was not required.

**Deployment constraint:** one API process per data directory on a local filesystem supporting SQLite locks. Shared/network filesystems, multi-host deployments and distributed job ownership are not supported. The local Docker volume passed the Stage 4 ownership check. Recheck locking on the target host. Older servers without this lock must be stopped before upgrading; the lock cannot coordinate with code that does not acquire it.

**Completion gate:** satisfied in the tested single-process/local-filesystem architecture: startup and recovery cannot invalidate another running instance's work or replay a submission. The later container check is recorded in Stage 4. Live social publication remains unverified.

## 4. High — Produce a working deployment artifact

**Locally complete on 14 December.** The hosted image uses Node 24, built-in SQLite and companion mode. The runtime excludes desktop browsers and npm modules. The image owns a writable local data volume and checks loopback GET /healthz. See README.md for deployment and backup commands.

**Completion gate met for the tested Docker environment.** Repeat tests/container-smoke.sh on the target host and check the real HTTPS proxy and volume before public onboarding. Keep one API process per local volume.

## 5. High — Establish data and account recovery

**Partially complete on 14 December.** Settings supports password changes, replacement single-use recovery codes and sign-out across devices. Recovery requires a previously saved code. Password changes and recovery revoke sessions and invalidate prior codes. Google accounts use provider recovery. An offline SQLite backup and restore rehearsal passed in Docker.

- Local offline backup and restore now support explicit folders. The drill verified refusal of active data, existing destinations, corrupted snapshots and incomplete startup. The original sessions survived in the source and were absent from the restored copy. See the [local recovery procedure](README.md#local-recovery-and-https-checks).
- Before hosting, define recovery objectives, retention and ownership. Schedule protected off-host backups and verify restoration from that storage.
- Password signup still treats email as an unverified identifier. Establish ownership verification before relying on email for recovery or identity.
- Two historical root .env revisions each contained two credential-like fields. No exact value matched local configuration in the limited comparison. Confirm provider revocation or rotate any still-valid exposed credentials. Assess repository and builder-cache exposure.

**Completion gate:** a restore drill succeeds, users have a tested account-recovery path, sessions can be revoked, and historical credential exposure has been assessed and addressed.

## 6. High — Complete release validation

**Locally verified on 14 December.** The tracked Calendar smoke selector now uses Scheduled. The worker timeout regression isolates the intentional hang from process startup. The release workflow runs a clean install, build, unit/API tests, synthetic browser checks and container rehearsal.

- The maintained localhost HTTPS test now covers the former ignored companion checks, including reply isolation and signed-out rejection. Confirm the GitHub Actions run when remote validation resumes.
- Validate the public origin and actual proxy using controlled accounts. Exercise Google sign-in, the installed companion, manual review and submission, and AI if enabled. Keep synthetic and live results separate.

**Completion gate:** complete end-to-end checks and controlled provider integration checks pass against the deployment candidate.

## 7. Medium — Bound resource use and add monitoring

**Implemented and tested locally on 14 December.** See [capacity and monitoring](README.md#capacity-and-monitoring) for the initial thresholds and event handling. The UI loads paged summaries across the calendar and retrieves individual attachments on edit. Hosted storage limits cover batches and individual writes. The connection pool protects active workspaces. AI requests have concurrency, rate and streamed byte limits.

- Verified 102 posts across pages, attachment retrieval and isolation, rollback after a storage limit, low-space recovery, AI stream cancellation, and eviction and reopening of idle databases.
- A running API rejected the 33rd overlapping request with 503 and recovered after the others completed. In Docker, 160 summary reads at concurrency eight on a single small workspace had a 34.7 ms 95th percentile. Exceeding 240 workspace calls produced 429 with Retry-After and a structured warning. Recreating the container and restoring the backup both preserved the fixture.
- A second local rehearsal stored 21 synthetic 1 MiB attachments and made 120 summary reads through TLS at concurrency six. The 95th percentile was 477.7 ms while other suites ran. The summaries omitted media and individual retrieval preserved the full payload. Docker recorded the 429 event in both stderr and the rotating local alert journal. These are local observations, not hosting performance targets.
- Remaining acceptance requires sustained load on the target host and verified external operator notifications.

**Completion gate:** capacity limits are documented and tested, overload fails predictably, and operators receive actionable failure alerts.

## 8. Lower — Clean up repository and frontend delivery

**Complete locally on 14 December.** Removed 8,430 generated dependency entries and two dist entries from Git tracking while retaining local copies. CI checks for reintroduction. Clean Windows and Docker builds produced byte-identical frontend files.

The photo editor loads on demand. Its advanced tools use separate canvas and controls chunks. The largest minified JavaScript file fell from 983.58 KB to 336.08 KB. This measures individual file size. Total download time on user networks remains unmeasured. Chromium opened the advanced editor successfully. The README documents the supported hosted deployment and its limits.

**Completion gate:** a clean checkout can be installed and built reliably, and documentation accurately describes deployment and operation.

## Release gate

**Local workflow verified.** Keep the server on loopback for the current scope. When hosting resumes, complete public acceptance, protected off-host recovery, historical credential review, remote CI, live provider checks, target-host load validation and operator alert delivery.

Complete priorities 1–6 and establish the capacity controls in priority 7 before onboarding production users. Clean-install/build verification is also required through priority 6; generated-file cleanup and bundle optimization in priority 8 should not displace security, integrity and recovery work. Passing local and synthetic tests does not clear hosted release gates.

This document is a plan, not evidence that remediation has been completed. Record implementation and verification results in `SECURITY_AUDIT.md` as each gate is satisfied.
