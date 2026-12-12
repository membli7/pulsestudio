# Production readiness priorities

Date: 12 December 2026 (Africa/Nairobi).

Target: hosted production deployment. Based on `SECURITY_AUDIT.md` and the agreed priority assessment.

**Current verdict: not ready for production.** Resolve the hosted architecture first: authentication, storage and browser-session design determine the remaining implementation work. Fixing Docker alone will not make the application production-ready.

## 1. Critical — Implement the hosted browser workflow

- Decide how users will sign in to social accounts and review posts: their own browser/companion, an interactive remote browser, or supported platform APIs.
- Replace the current assumption that users can interact with browser windows opened on the server machine.
- Define where authentication, workspace storage, browser profiles and publishing workers run.

**Completion gate:** a hosted user can securely sign in, prepare content, review the actual destination and approve publication through the chosen architecture.

## 2. Critical — Secure public access and authentication

- Implement the production HTTPS domain, exact origin validation and trusted-proxy configuration.
- Set `Secure` session and OAuth cookies for hosted use.
- Account/client login limits are implemented for a single API process: 20 attempts per client/account and 100 per client per minute, with bounded counter storage and `Retry-After`. Complete trusted-proxy client identification and shared counters if multiple API processes are deployed.
- Verify authentication, CSRF/origin protection and tenant isolation through the public deployment.

**Completion gate:** public-domain access works securely, one client's failed logins cannot block every user, and users cannot access another workspace.

**Implementation progress (12 December 2026):** removed the process-wide login bucket. The Node entry point supplies the socket peer address and does not trust incoming forwarding headers. All 54 unit/API tests pass, including four new limiter regressions. Hosted HTTPS, cookies, proxy configuration and public-deployment checks remain open; this priority is not complete.

## 3. High — Protect publishing state from concurrent servers

- Initially enforce one API instance per data directory and fail clearly if another starts.
- If multiple instances are required, implement coordinated job ownership and recovery.
- Test concurrent startup, active submissions and server restarts.

**Completion gate:** startup and recovery cannot invalidate another running instance's work or trigger duplicate submissions.

## 4. High — Produce a working deployment artifact

- Update the Docker runtime to a supported version and include required runtime dependencies.
- Provision persistent writable storage with appropriate non-root permissions.
- Correct health checks and verify network access through the intended deployment topology.
- Install browser dependencies and provide an interaction path if required by the architecture selected in step 1.

**Completion gate:** the actual container builds, starts, reports health correctly, shuts down safely and retains required data across restart.

## 5. High — Establish data and account recovery

- Implement backups and verify restoration into an isolated environment.
- Define recovery objectives and operational ownership.
- Implement session revocation and password recovery.
- Assess historical committed secrets immediately. If any remain valid in a deployed or shared environment, rotate them before further deployment work.
- Assess historical repository and builder-cache exposure where applicable.

**Completion gate:** a restore drill succeeds, users have a tested account-recovery path, sessions can be revoked, and historical credential exposure has been assessed and addressed.

## 6. High — Complete release validation

- Repair the browser smoke test's outdated selector and run the entire workflow through completion.
- Maintain automated security regressions and browser checks as release checks.
- Verify real Google sign-in and the chosen publishing workflow using controlled accounts.
- Keep synthetic test results distinct from live integration acceptance.

**Completion gate:** complete end-to-end checks and controlled provider integration checks pass against the deployment candidate.

## 7. Medium — Bound resource use and add monitoring

- Add pagination, storage/request quotas and bounded database connections.
- Limit AI response sizes and concurrent resource use.
- Monitor errors, disk space, worker failures and unresolved publishing attempts.
- Test expected load and overload behavior.

**Completion gate:** capacity limits are documented and tested, overload fails predictably, and operators receive actionable failure alerts.

## 8. Lower — Clean up repository and frontend delivery

- Remove tracked generated dependencies through a deliberate repository cleanup.
- Verify clean installation and reproducible builds.
- Reduce oversized frontend bundles where practical.
- Align the README with the implemented hosted architecture and supported workflows.

**Completion gate:** a clean checkout can be installed and built reliably, and documentation accurately describes deployment and operation.

## Release gate

Complete priorities 1–6 and establish the capacity controls in priority 7 before onboarding production users. The existing passing tests provide a foundation, but do not clear these blockers. Priority 8 improves maintainability and delivery quality; it should not displace the security, integrity and recovery work above.

This document is a plan, not evidence that remediation has been completed. Record implementation and verification results in `SECURITY_AUDIT.md` as each gate is satisfied.
