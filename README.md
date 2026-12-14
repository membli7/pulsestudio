# Poppy Social Studio

Poppy is a local-first social planning workspace. Create drafts, edit photos, collect ideas, add account shortcuts, and set publishing reminders. Open the real platform to review and publish or message someone. Browser-assisted use needs no paid social API subscription.

## Run

Use Node 24, then `npm ci` and `npm start`. Open the localhost URL printed in the terminal (normally http://127.0.0.1:8787). Create an account with an email and a password of at least 12 characters. Password signup uses email as an unverified identifier.

In **Settings → Account security**, generate a single-use recovery code with your current password and keep it in a password manager. **Forgot password?** requires your email and that saved code. There is no email reset. Changing or resetting the password signs out all Poppy sessions and invalidates the code. Generate a replacement after signing back in. Google users recover access through Google. **Sign out on all devices** leaves social platform sessions separate.

`npm run api` starts the same server without rebuilding. For frontend development, run that server and `npm run web:dev` in separate terminals. Vite proxies API calls to port 8787, so keep that port available for development.

The supported runtime is `scripts/start-local-server.mjs` → `src/localApi.js`, with `worker/index.js` providing the optional AI proxy. Historical Express routes are retained for reference and their dependencies are excluded from the active manifest. The desktop browser controller uses Playwright from the development install. Hosted containers use Node's built-in SQLite and the user's companion. The standalone Cloudflare worker does not provide the authenticated backend.

## Local recovery and HTTPS checks

For a local password account, keep the single-use recovery code outside this computer. For a database backup, stop the local API and run the following from the project root with Node 24. Substitute your configured data folder if you set `POPPY_DATA_DIR`. Use a new directory name each time.

```powershell
# Load POPPY_BACKUP_KEY from your secret manager before both operations.
New-Item -ItemType Directory -Force backups
node scripts/offline-snapshot.mjs backup data backups/snapshot-001
node scripts/offline-snapshot.mjs restore backups/snapshot-001 restored-data
```

Use a cryptographically random 32-byte key encoded as 64 hex characters. Escrow the key separately from the snapshot and retain the corresponding key for each backup. Losing it prevents recovery. The utility requires POPPY_BACKUP_KEY for both operations and rejects legacy plaintext snapshots. Keep the prior tool version and original data available for a supervised migration. The manifest exposes database filenames. Protect the temporary directory used for a plaintext SQLite copy and the restored volume with OS access controls and disk encryption. Restrict Windows ACLs to the operator.

Restoring clears sessions, OAuth state and prior recovery codes and replaces password hashes. For each password account, verify ownership independently before issuing a new recovery code with the restored API stopped. Use a fresh private output path outside the data directory.

~~~powershell
node scripts/offline-snapshot.mjs issue-code restored-data verified-owner@example.com C:\Private\new-code.txt
~~~

Deliver the code confidentially to the verified owner, remove the private file after handoff and use Forgot password to set a new password. Reissuing replaces an outstanding code. A successful reset closes the restore request. Google sign-in remains separate. Review account membership and changes since the backup before reopening access.

The restore command creates a separate copy. To check it without switching the normal installation, open a separate PowerShell window, set `$env:POPPY_DATA_DIR = (Resolve-Path restored-data).Path` and `$env:POPPY_PORT = '18788'`, then run `npm run api`. Use a separate browser profile to sign in at http://127.0.0.1:18788 and verify the expected drafts. Cookies for 127.0.0.1 are shared across ports in the same profile. Close the test server and that shell when finished. Keep the original folder until recovery is confirmed. Snapshot folders and interrupted outputs are blocked from normal startup. Snapshot files use AES-256-GCM and an authenticated manifest. Operations alerts and device-side photos are excluded.

For a disposable HTTPS rehearsal, build the Docker image as `poppy:check`, pull `nginx:stable-alpine` in the same Docker engine and run `node --test tests/localhost-https.mjs` from the project root. Windows uses the Ubuntu WSL distribution. The test needs OpenSSL, curl, Docker and Playwright Chromium. It publishes a random loopback port, creates a one-day certificate, checks it with curl and pins its key in the test browser. It runs with a disposable volume and removes the test stack on exit. It does not change the system trust store. The regular local companion uses http://127.0.0.1:8787.

## Hosted container and offline recovery

Build with `docker build -t poppy:check .`. On Linux or WSL run `bash tests/container-smoke.sh poppy:check` to rehearse startup, proxy headers, locking, shutdown, recreation and backup restoration with disposable volumes. The test uses an internal Docker network and a simulated proxy peer. Public TLS and live providers still need acceptance.

For staging, use a private network shared with one HTTPS proxy. Substitute its actual network name, stable socket IP and studio domain. Configure the proxy as described below and forward to `poppy:8787`. Keep the API port private. Use one replica and a local named volume. The image runs as the Node user. The loopback-only Docker probe checks the HTTP listener and frontend entry file after storage ownership is acquired.

```sh
docker run -d --name poppy --network studio-private --stop-timeout 20 \
  -e POPPY_PUBLIC_ORIGIN=https://studio.example.test -e POPPY_TRUSTED_PROXIES=172.28.0.2 \
  -v poppy-data:/app/data poppy:check
```

For an offline backup, stop the API first. Use a fresh volume name for each snapshot and each restore. The backup process acquires the source ownership lock and takes SQLite snapshots. It removes login sessions and pending OAuth states from the snapshot. Restore checks the database list, SHA-256 checksums and SQLite integrity. Discard incomplete output if a command fails.

```sh
docker stop -t 20 poppy
docker run --rm --network none -e POPPY_BACKUP_KEY -v poppy-data:/source -v poppy-snapshot-001:/app/data poppy:check node scripts/offline-snapshot.mjs backup
docker start poppy
docker run --rm --network none -e POPPY_BACKUP_KEY -v poppy-snapshot-001:/source:ro -v poppy-restored-001:/app/data poppy:check node scripts/offline-snapshot.mjs restore
```

Test the restored volume in isolation before switching over. Use the offline issue-code procedure above for password accounts. In Docker mount the restored volume at /app/data and a private writable directory at /private for the code file. Protect snapshots like production data and keep a separate encrypted off-host copy. The commands cover server SQLite databases only. Photos held exclusively in browser storage and social sessions remain on user devices.

## Single-host deployment and incident response

Use deploy/compose.yaml with Docker Compose on a Linux host. Rehearse with "bash tests/compose-smoke.sh poppy:phase4" after building the tagged image. The rehearsal creates a disposable volume, temporary certificate and loopback listener on port 19443.

For a real installation set POPPY_IMAGE to the accepted image, POPPY_VOLUME to an existing dedicated local volume, POPPY_TLS_DIR to an absolute directory containing studio.crt (full chain) and studio.key, and POPPY_PUBLIC_ORIGIN to the exact HTTPS origin. The default proxy listener is 127.0.0.1:8443. Set POPPY_LISTEN to the intended interface and port only for an approved deployment. Keep the API port private. Reserve 172.30.84.0/28 or change the subnet, both addresses and proxy trust together. Keep a single API owner. Use a protected environment file outside the repository and validate with "docker compose --env-file /private/poppy.env -f deploy/compose.yaml config --quiet". Start with the same command replacing "config --quiet" with "up -d --wait". Verify the public certificate chain, origin, account separation, forwarded headers and proxy rejection of /healthz.

Build the extension with "node scripts/build-companion.mjs" followed by the exact HTTPS origin. Use a clean checkout and inspect .work/companion-package before distribution. Verify the origin in config.js and manifest permissions. Record the package digest and test a clean installation with two authorized accounts before release.

Set POPPY_ALERT_WEBHOOK to a protected HTTPS JSON receiver URL. The API sends event name, timestamp, service and applicable status or free bytes. It rejects redirects and retries transient failures once. Delivery is best effort. Monitor stderr and alerts.jsonl independently. Run "POPPY_SOAK=1 bash tests/container-smoke.sh poppy:phase4" for an isolated test receiver and quota recovery check.

| Incident | Operator response | Evidence before reopening |
| --- | --- | --- |
| Low disk or storage full | Pause growth, preserve the volume, expand storage and check quotas. | Disk sample exceeds the threshold and a disposable write succeeds. |
| Overload or repeated errors | Respect retry deadlines, reduce incoming work and inspect memory and active requests. | Verify a fresh workspace stays available and the affected workspace recovers. |
| Failed alert delivery | Inspect receiver availability, TLS and logs without copying the secret URL. | Confirm an acknowledged event with the monitoring owner. |
| Failed deploy or volume contention | Stop the new API, confirm the original owner has stopped before switching, and retain the original volume. | Verify health, account isolation and draft persistence with the last compatible image. Restore into a separate volume if needed. |
| Uncertain publication | Pause retries and have the account owner check the platform. | Record the confirmed outcome before any further submission. |

## Capacity and monitoring

These initial limits assume one hosted Node process per local volume. Validate them against the expected workspace sizes, hosting memory and traffic before launch.

| Resource | Behavior at the limit |
| --- | --- |
| API traffic | Up to 32 active API requests per process. Further requests receive 503 with a two-second retry interval. The internal health probe stays available. |
| Workspace traffic | Each signed-in account has 240 workspace requests per minute, shared across sessions. Excess requests receive 429 and Retry-After. Sign-out and account access remain separate. |
| AI | Ten starts per minute per account, one active per account, four per process. Text responses over 64 KiB and images over 4 MiB are rejected with 502, including streamed responses without a size header. |
| Hosted SQLite | Up to 16 open workspace databases plus authentication and the separate ownership lock. Idle connections are evicted first. If all are busy, a new workspace receives 503. |
| Workspace storage | Hosted workspaces have a 64 MiB SQLite page budget and 2,000 rows per collection of posts, ideas or shortcuts. Excess writes return 507. Existing larger databases are preserved. Allow extra space for SQLite journals, authentication, logs and backups. |
| Disk reserve | Below 512 MiB available on the data volume, hosted signup and workspace content writes pause. Read and deletion routes stay available. Space is sampled at startup and every minute. |

List requests accept `limit` (1–100, default 50) and `before` (the previous response's `next` cursor). A null cursor ends the list. Pages use newest insertion first and aim for 2 MiB, allowing an oversized first record. The app collects all pages for reminders and analytics, using `summary=1` to omit post images. Editing retrieves the attachment from the individual post endpoint.

Collect stdout and stderr from the API container. Filter JSON lines by `service=poppy`. Each event emits its first warning immediately and a `capacity` summary every minute reports event counts, free space, process memory and active AI requests. Counters reset on restart. The API also records timestamped warnings in `alerts.jsonl` under the data directory. It rotates the file at 1 MiB and keeps one prior file. Use `Get-Content data/alerts.jsonl -Tail 20` after the first local alert. If the journal cannot be written, stderr reports `alert_write_failed`. Route these events to the operator and test delivery in staging.

- For `low_disk`, `storage_full` or `disk_check_failed`, check volume space, mount permissions and the workspace budget. Preserve SQLite files and journals.
- For `api_overload`, `workspace_throttled` or repeated `server_error`, inspect load and upstream availability. Honor Retry-After. Avoid running extra servers on the same volume.
- For `browser_worker_lost`, `review_submission` or `unresolved_on_open`, check the platform and reconcile publishing history before retrying. These events concern the desktop worker or historical jobs. Hosted companion submissions remain manual.

## Backend process architecture

### Selected hosted architecture: browser companion

The hosted design uses each user's own Chrome/Edge browser and the Poppy companion. Authentication and workspace SQLite data remain on the Poppy server. Social sign-in cookies and browser profiles stay on the user's device. The companion checks the authenticated Poppy tab, opens platform tabs and fills explicitly selected empty editors. Users attach media, review the actual destination/account/audience and click the platform's publish button themselves. This workflow does not create a verified publishing receipt, and reminders do not dispatch posts.

Set `POPPY_PUBLISHING_MODE=companion` in the server environment and restart to use this interface and disable managed-browser API actions. `.env.example` recommends this mode. Existing installations without the setting retain `local-browser`; invalid values fail server startup. No existing `.env`, browser profiles or account data are migrated by this change.

Build an extension package for your intended studio origin:

```powershell
node scripts/build-companion.mjs https://your-studio.example
```

Load `.work/companion-package` as an unpacked extension in Chrome/Edge. The package grants access to that hostname only and checks the exact origin, including port, at runtime. It rejects wildcard hosts, non-HTTPS hosted addresses and URLs containing credentials, paths, queries or fragments. Keep a signed-in studio tab open. For local testing use `http://127.0.0.1:8787`, or load the source `extension` folder directly. Install only one studio package per browser profile to avoid competing bridges. Extension-store distribution is not implemented.

**This is an architecture implementation step, not a hosted release.** Public HTTPS origin checks, Secure cookies, explicit proxy trust and exclusive data-directory ownership are implemented in the Node server. Deployment and live acceptance remain open in `PRODUCTION_READINESS_PLAN.md`. Synthetic tests do not establish that a public deployment works.

Companion checks: `npm test`, `node --test tests/companion-browser.mjs`, and `node --test tests/companion-ui.mjs` after building. The UI test reads `dist` by default; set `POPPY_TEST_BUILD_DIR` to test a separate build directory. Tests use synthetic pages or in-memory databases and do not publish to live platforms.

### Hosted HTTPS access (single API process)

Configure the Node server behind one TLS-terminating reverse proxy. Replace the example origin with your real domain; these are configuration examples, not a deployed site:

```dotenv
POPPY_PUBLIC_ORIGIN=https://studio.example.com
POPPY_PUBLISHING_MODE=companion
POPPY_TRUSTED_PROXIES=127.0.0.1
POPPY_HOST=127.0.0.1
POPPY_PORT=8787
```

The proxy must accept only the intended public hostname, terminate HTTPS with a valid certificate, redirect external HTTP to HTTPS, and overwrite these upstream headers:

| Header | Required upstream value |
| --- | --- |
| `Host` | The public origin's host and non-default port, if any |
| `X-Forwarded-Proto` | `https` for a request actually received over HTTPS |
| `X-Forwarded-For` | Exactly one literal client IP, taken from the proxy's client socket |

Do not copy incoming forwarding headers or append a forwarding chain. `Forwarded` and `X-Forwarded-Host` do not select an origin or client identity. Configure `POPPY_TRUSTED_PROXIES` with the proxy's exact upstream socket IPs, comma-separated; wildcard, hostname and CIDR trust are rejected. The backend rejects untrusted peers, missing/ambiguous client IPs, wrong hosts and non-HTTPS forwarding. If proxy and API are in separate containers, use the actual proxy IP, bind with `POPPY_HOST=0.0.0.0`, and restrict the backend network to that proxy. Multi-hop CDN/proxy chains require a separately designed trust policy and are not supported by this configuration.

Hosted session and OAuth cookies are HttpOnly, SameSite=Lax and Secure; responses set HSTS for this host. Writes require an exact matching Origin, or an exact-origin Referer when Origin is absent. Cross-site writes are rejected. Local Vite origins are not accepted in hosted mode. These source-origin checks follow [OWASP's CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

If Google sign-in is enabled, set both credentials and register/set `GOOGLE_REDIRECT_URI=https://studio.example.com/api/auth/google/callback`. Startup rejects a mismatched redirect. Build the companion package for the same public origin. No existing `.env` or account data is changed automatically.

Run exactly one API process per data directory. Login limits are 20 attempts per client/account and 100 per client per minute, with bounded process-local counters and `Retry-After`. The trusted proxy supplies the client identity, so separate clients do not share one proxy bucket. Counters reset on restart; shared counters and coordinated storage/job ownership are prerequisites for multiple API processes. Startup fails on an occupied port in both local and hosted modes rather than silently choosing another port.

`npm test` includes hosted configuration/API security tests and a disposable running-server proxy test. To verify browser behavior against a synthetic HTTPS origin and a fresh build:

```powershell
npm run build -- --outDir .work/stage2-build
$env:POPPY_TEST_BUILD_DIR='.work/stage2-build'
$env:POPPY_TEST_PUBLIC_ORIGIN='https://studio.example.test'
node --test tests/companion-ui.mjs
```

This browser test intercepts HTTPS requests; it does not test a deployed TLS certificate or real proxy. Before closing Stage 2, verify sign-in, logout, cookie attributes, rejection of spoofed proxy/origin headers, client throttling and workspace isolation through the actual public deployment. Live Google OAuth remains a separate acceptance check when enabled.

### Legacy local-browser mode

The backend now has two Node.js processes:

- **API process** (`scripts/start-local-server.mjs` / `src/localApi.js`): authentication, authorization, SQLite storage, static assets, and the optional AI proxy.
- **Browser worker** (`src/posting/browserWorker.js`): owns Playwright contexts, persistent account profiles, preparation, and one-time publishing approvals.

`src/posting/browserWorkerClient.js` starts the worker on the first browser-open request and communicates over Node's private parent/child IPC channel. It opens no extra network port. The API resolves the authenticated account before dispatching commands. The worker gets a restricted environment, excluding Google, SMTP, and database credentials. This is process/crash isolation, not an OS security sandbox; both processes still run as your Windows user.

No database or profile migration is required. The existing `data/` and `.work/browser-profiles/` paths remain unchanged. Start everything using the same `npm start` command.

Commands have a 45-second deadline and a bounded pending-request count. Up to four managed account browsers can be open at once (including launches in progress); close one before opening another. Closing just the managed tab can be recovered by Open account browser, which reuses the existing context rather than launching a conflicting profile. Failed launches release their capacity and close partially created contexts. Worker exits and timeouts fail pending requests without replaying them. Affected accounts show **interrupted** and approvals are discarded. Check the platform for any actual submission, then choose **Close browser** to acknowledge the interruption before reopening. The next explicit open starts a replacement worker; it never resumes a publish automatically. After a forced termination, a leftover browser window or profile lock may need to be closed manually.

Normal server shutdown asks the worker to drain active work and close its browsers, with a bounded shutdown deadline. Loss of the parent IPC connection also triggers worker cleanup. Worker-session notices live in API memory, but publishing attempts now have a durable SQLite journal. On restart, a dispatched but unfinished submission becomes submission_unknown and blocks new preparation for that account until explicitly resolved. Unused approvals expire on restart.

Worker failure tests use disposable processes and synthetic data, and verify that login and draft saving continue after the browser worker exits.

## Sign in with Google

1. Create an OAuth **Web application** client in Google Cloud Console and configure its consent screen/test users.
2. Register `http://127.0.0.1:8787/api/auth/google/callback` as an authorized redirect URI.
3. Copy the Google settings from `.env.example` into your existing `.env`, then enter your client ID and secret. Do not overwrite other local settings or commit secrets.
4. Restart Poppy and open the app on port 8787. The Continue with Google button appears when all three settings are present.

The server uses an authorization code exchange with PKCE and browser-bound, single-use state, then reads verified identity from Google's userinfo endpoint. Provider access tokens are not persisted. Google identity and social platform connections are separate. A matching password account is not silently linked to a Google identity: use its password instead.

Google setup reference: https://developers.google.com/identity/openid-connect/openid-connect

## Accounts and browser companion

In Settings, add an account label and platform. These are **shortcuts**, not verified OAuth connections. The composer copies a caption and opens a platform tab; attach the media and submit there. Messages links open the real inbox. Poppy does not import messages, followers, reach, or reactions.

For the optional Chrome/Edge extension:

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable Developer mode, choose **Load unpacked**, and select this repository's `extension` folder.
3. Open Poppy Browser Companion, select your platforms, and click **Open selected platforms**.

### Multi-platform workflow

Open http://127.0.0.1:8787 in the Chrome or Edge profile with the extension. Reload both after updating. The bridge uses this address only. Use separate browser profiles for different clients or people sharing a computer.

- In New post, write a caption and expand **Share across platforms or plan a week**. Select destinations and open the tabs together. Sign in, prepare media and right-click an empty text area or editable caption on each site. Choose **Use this empty editor for Poppy**. Pin the extension to see its check mark. Mark one editor per platform.
- Return to Poppy and choose **Fill selected editors** within ten minutes. The extension uses temporary active-tab access. It checks the document, URL and field before inserting text. Rich editors can reject a change. Review the caption, media, account and audience in every tab and submit there.
- Select a start time in Nairobi and one or more days to create independent reminders for each day and destination. Edit or delete them in Calendar. Save separate batches for different daily content. The extension stores times by workspace and sends a generic alert when the browser is running. Enable browser and OS notifications. Alerts can be delayed while asleep.
- In Inbox, open selected inboxes. For YouTube, open comments in Studio. Select message text on a supported site, right-click and choose **Add selection to Poppy reply queue**. Use the companion side panel to draft and copy a reply. Check the recipient before sending. The source URL may open the general inbox.
- Keep a signed-in studio tab open at the address above. Companion 2.1 uses loopback host access to locate that tab and verify your session. Captions, clips, reply drafts and marked editors are locked to the current sign-in. Signing out locks those items, even if you later sign back in to the same account. Copy anything you need before signing out. The browser clears session storage when its session ends. Social sites may stay signed in separately.
- To install the desktop web app, run the local server and use the browser's **Install Poppy Social Studio** or **Install this site as an app** command. Keep the server running. Companion features depend on extension support in that window.

### Local account browsers and confirmed publishing

1. Add an account in Settings, then choose **Open account browser**. If Chromium is missing, run `npx playwright install chromium` once.
2. Sign in manually in that window. Each Poppy user/account has a separate persistent Chromium profile under `.work/browser-profiles/<user>/<account>/`.
3. In New post, select the platform and account profile. Write your caption and click **Prepare caption in browser**.
4. X supports text-caption preparation. For Instagram, manually choose Create, attach the photo/video, and advance to the caption screen before preparing. Attachments in Poppy are not automatically uploaded in this first adapter version.
5. Review the actual signed-in account, caption, media, and audience in the browser. Tick the confirmation checkbox and choose **Confirm and submit once**.

The preparation step never clicks Post/Share. Confirmation is single-use, expires after five minutes in both the UI and server, and checks that the caption and page URL have not changed. Editing the caption clears the confirmation checkbox, even if the old text is later restored. Account labels are user-provided, not verified account identities; check the actual account in the browser. Changes to media or audience must also be reviewed there.

A visible platform success message produces `verified`; a successful click without that signal produces `submitted`. A click that errors produces `submission_unknown`, because a timeout can occur after a post was submitted. Poppy never automatically retries either outcome. Check the platform before closing/reopening that browser for another post. Every preparation saves an immutable job snapshot and its linked draft in SQLite before browser work. Confirmation saves the approval timestamp and increments the attempt count before dispatching the submit command. Job state and transition events persist across restarts. A platform-confirmed result marks the matching draft published; it never overwrites a newer draft edit.

Calendar now includes Publishing history (latest 200 jobs), with account, caption, timestamps, attempt count, and result. For submitted or submission_unknown jobs, inspect the real platform and choose I checked: published or I checked: not published, including an explanatory note. A user-reported publication is labelled user_verified, distinct from the adapter's platform confirmation. History remains even if a draft or account shortcut is removed. Attachments are stored as intended draft snapshots; their upload is still manually reviewed and not independently verified.

Recovery enforces one API server per data directory. The API acquires a dedicated SQLite ownership lock before serving requests or opening workspace databases; a second server exits with a clear error. Creating another publishing-service object within that process does not repeat recovery. No automatic retry or unattended scheduled dispatch has been added.

Login screens, recognized human-verification challenges, ambiguous controls, and unsupported layouts pause for manual attention. There is no CAPTCHA solving, stealth fingerprinting, proxy rotation, or verification bypass. Adapter selectors currently target English interfaces and are tested against synthetic layouts; live platform UI changes may require updating them.

All listed platforms can open in dedicated profiles, but only X and Instagram have caption/confirmed-submit adapters in this version. Messages remain manual in the platform; there is no automated DM sending or inbox synchronization. Scheduling remains a reminder workflow, never unattended publishing.

**Close browser** closes the window and keeps its sign-in. Sign out of Poppy closes the current user's managed browsers; an in-progress action must finish first. Removing an account closes its browser but preserves profile files. The ordinary Open platform link and extension use your default browser, not these managed profiles.

Profile files contain sensitive session material. They are not a custom encrypted vault and must be protected by your OS account and disk security. Use an established password manager; Poppy does not accept social passwords in its own forms.

## Storage and reminders

`POPPY_DATA_DIR` optionally selects an absolute persistent data directory; an unset/blank value keeps the existing project `data/` folder. A relative value resolves against the server's working directory. Changing the setting does not migrate existing accounts or data. Browser profiles remain in their existing `.work/browser-profiles/` location.

The API retains an exclusive transaction on `.poppy-owner.sqlite` until it exits, including during graceful HTTP/browser-worker drain. The file contains no account data. Keep this file in place and never delete it to force takeover of a running process. A crash releases the operating-system lock, so the next process can start without manual stale-file cleanup. This uses [SQLite's exclusive locking](https://www.sqlite.org/lockingv3.html) on a separate file, leaving workspace database transactions independent.

Use a local filesystem with reliable SQLite locking, not a shared/network filesystem or a multi-host data mount. Stop all older Poppy servers before upgrading: code without the lock cannot be excluded by this protocol. Container-volume ownership, permissions and locking still need deployment acceptance. On shutdown, the server waits for active requests and browser cleanup for up to 15 seconds while retaining ownership; interrupted submissions remain unknown and are never automatically replayed.

Each new account has a separate SQLite workspace under `data/`; session tokens are random and only their hashes are stored. Passwords use salted scrypt hashes. Session cookies are HttpOnly and SameSite=Lax, with Secure added in hosted mode. The server defaults to loopback and checks request origins. Hosted access requires the explicit HTTPS/proxy settings above; filesystem data is not an encrypted vault.

Existing `data/default.sqlite`, other old databases, browser gallery keys, and `.work/sessions` are preserved and are **not automatically assigned** to new accounts. Assigning old shared content to the first person who signs up would expose it. A deliberate migration is needed if you want that content moved.

Photo gallery copies remain in browser storage, keyed by workspace; they are not encrypted and can be lost when browser data is cleared. Download important photos. Back up `data/` while the server is stopped; include existing files rather than deleting/resetting them.

A scheduled item is a **publishing reminder** visible in Calendar and Dashboard, including overdue items. The optional companion can show browser notifications. Open Poppy to review each reminder. The automatic Playwright scheduler is disabled. Historical simulation results are labelled simulated, never published.

## Open-source strategy and limitations

Self-hosting software can remove vendor subscription costs, but it cannot remove platform access requirements. Postiz is an option for a later official-API integration; its self-hosted edition still needs your own developer applications and approvals. Browser-assisted manual posting supports personal accounts where the platform itself allows those actions; it does not require changing an account to business solely for Poppy.

Do not treat Playwright as a universal API substitute. X explicitly disallows non-API website scripting for automation. A cloud browser would not remove that restriction. Check each platform before adding an automatic connector.

References:
- https://github.com/gitroomhq/postiz-app
- https://help.x.com/en/rules-and-policies/x-automation

The optional AI tools still call Pollinations and send their prompts externally. Availability, price, and limits are provider-controlled, not guaranteed free. No paid integration was added. A fully offline model backend is not part of this change.

## Verification

- `npm test`: unit/API tests, including password login/logout, workspace isolation, CRUD, date validation, origin rejection, and a mocked Google code exchange/replay test.
- `npm run build`: production React build.
- `node --test tests/browser-workflow.mjs`: real Chromium on intercepted synthetic pages; checks profile isolation/persistence, challenge pauses, changed-caption rejection, expiration, single-use confirmation, and verified versus unverified submission. No live social requests are made.
- `node --test tests/browser-smoke.mjs`: headless browser workflow against a disposable in-memory server; requires an installed Playwright Chromium browser.

Live Google sign-in requires your OAuth setup and has not been verified against a real Google account. Live social publishing has not been tested against real accounts. Automated messaging, cloud computers, encrypted profile vaults, external analytics, and extension-store distribution are not implemented.
