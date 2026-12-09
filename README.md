# Poppy Social Studio

Poppy is a local-first social planning workspace. Create drafts, edit photos, collect ideas, add account shortcuts, and set publishing reminders. Open the real platform to review and publish or message someone. Browser-assisted use needs no paid social API subscription.

## Run

Use Node 24, then `npm install` and `npm start`. Open the localhost URL printed in the terminal (normally http://127.0.0.1:8787). Create an account with an email and a password of at least 12 characters. The email is a local account identifier; password signup does not send verification mail. Password recovery is not implemented yet.

`npm run api` starts the same server without rebuilding. For frontend development, run that server and `npm run web:dev` in separate terminals. Vite proxies API calls to port 8787, so keep that port available for development.

The supported runtime is `scripts/start-local-server.mjs` -> `src/localApi.js`, with `worker/index.js` providing the optional AI proxy. `src/server.js` is a compatibility entry for the same server. Historical Express middleware/routes and older Playwright adapters are retained for reference. The active browser controller is `src/posting/browserWorkflow.js`. Cloudflare and Docker deployment are not supported by this local-only release.

## Backend process architecture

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

The extension stores only selected platform names. It does not request host, password, cookie, scripting, or page-reading permissions. It opens ordinary tabs in the current browser profile. Use separate browser profiles for different accounts on the same platform. The extension is a standalone launcher; it does not synchronize the Poppy account list.

### Local account browsers and confirmed publishing

1. Add an account in Settings, then choose **Open account browser**. If Chromium is missing, run `npx playwright install chromium` once.
2. Sign in manually in that window. Each Poppy user/account has a separate persistent Chromium profile under `.work/browser-profiles/<user>/<account>/`.
3. In New post, select the platform and account profile. Write your caption and click **Prepare caption in browser**.
4. X supports text-caption preparation. For Instagram, manually choose Create, attach the photo/video, and advance to the caption screen before preparing. Attachments in Poppy are not automatically uploaded in this first adapter version.
5. Review the actual signed-in account, caption, media, and audience in the browser. Tick the confirmation checkbox and choose **Confirm and submit once**.

The preparation step never clicks Post/Share. Confirmation is single-use, expires after five minutes in both the UI and server, and checks that the caption and page URL have not changed. Editing the caption clears the confirmation checkbox, even if the old text is later restored. Account labels are user-provided, not verified account identities; check the actual account in the browser. Changes to media or audience must also be reviewed there.

A visible platform success message produces `verified`; a successful click without that signal produces `submitted`. A click that errors produces `submission_unknown`, because a timeout can occur after a post was submitted. Poppy never automatically retries either outcome. Check the platform before closing/reopening that browser for another post. Every preparation saves an immutable job snapshot and its linked draft in SQLite before browser work. Confirmation saves the approval timestamp and increments the attempt count before dispatching the submit command. Job state and transition events persist across restarts. A platform-confirmed result marks the matching draft published; it never overwrites a newer draft edit.

Calendar now includes Publishing history (latest 200 jobs), with account, caption, timestamps, attempt count, and result. For submitted or submission_unknown jobs, inspect the real platform and choose I checked: published or I checked: not published, including an explanatory note. A user-reported publication is labelled user_verified, distinct from the adapter's platform confirmation. History remains even if a draft or account shortcut is removed. Attachments are stored as intended draft snapshots; their upload is still manually reviewed and not independently verified.

Recovery assumes one API server is running against this data directory. Concurrent API servers are not supported. No automatic retry or unattended scheduled dispatch has been added.

Login screens, recognized human-verification challenges, ambiguous controls, and unsupported layouts pause for manual attention. There is no CAPTCHA solving, stealth fingerprinting, proxy rotation, or verification bypass. Adapter selectors currently target English interfaces and are tested against synthetic layouts; live platform UI changes may require updating them.

All listed platforms can open in dedicated profiles, but only X and Instagram have caption/confirmed-submit adapters in this version. Messages remain manual in the platform; there is no automated DM sending or inbox synchronization. Scheduling remains a reminder workflow, never unattended publishing.

**Close browser** closes the window and keeps its sign-in. Sign out of Poppy closes the current user's managed browsers; an in-progress action must finish first. Removing an account closes its browser but preserves profile files. The ordinary Open platform link and extension use your default browser, not these managed profiles.

Profile files contain sensitive session material. They are not a custom encrypted vault and must be protected by your OS account and disk security. Use an established password manager; Poppy does not accept social passwords in its own forms.

## Storage and reminders

Each new account has a separate SQLite workspace under `data/`; session tokens are random and only their hashes are stored. Passwords use salted scrypt hashes. Session cookies are HttpOnly and SameSite=Lax. The server binds to loopback and checks request origins. This is local authentication, not an encrypted disk vault or a hosted SaaS deployment.

Existing `data/default.sqlite`, other old databases, browser gallery keys, and `.work/sessions` are preserved and are **not automatically assigned** to new accounts. Assigning old shared content to the first person who signs up would expose it. A deliberate migration is needed if you want that content moved.

Photo gallery copies remain in browser storage, keyed by workspace; they are not encrypted and can be lost when browser data is cleared. Download important photos. Back up `data/` while the server is stopped; include existing files rather than deleting/resetting them.

A scheduled item is a **publishing reminder** visible in Calendar and Dashboard, including overdue items. It does not send an OS notification or publish automatically; open Poppy to review it. The automatic Playwright scheduler is disabled. Historical simulation results are labelled simulated, never published.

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
