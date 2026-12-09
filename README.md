# Poppy Social Studio

Poppy is a local-first social planning workspace. Create drafts, edit photos, collect ideas, add account shortcuts, and set publishing reminders. Open the real platform to review and publish or message someone. Browser-assisted use needs no paid social API subscription.

## Run

Use Node 24, then `npm install` and `npm start`. Open the localhost URL printed in the terminal (normally http://127.0.0.1:8787). Create an account with an email and a password of at least 12 characters. The email is a local account identifier; password signup does not send verification mail. Password recovery is not implemented yet.

`npm run api` starts the same server without rebuilding. For frontend development, run that server and `npm run web:dev` in separate terminals. Vite proxies API calls to port 8787, so keep that port available for development.

The supported runtime is `scripts/start-local-server.mjs` -> `src/localApi.js`, with `worker/index.js` providing the optional AI proxy. `src/server.js` is a compatibility entry for the same server. Historical Express middleware/routes and Playwright adapters are retained for reference, not used by the application. Cloudflare and Docker deployment are not supported by this local-only release.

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

Use your browser password manager or an established password vault. Poppy deliberately does not implement its own social-password vault. Browser sessions remain controlled by the browser and platform; removing a Poppy shortcut does not log the platform out.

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
- `node --test tests/browser-smoke.mjs`: headless browser workflow against a disposable in-memory server; requires an installed Playwright Chromium browser.

Live Google sign-in requires your OAuth setup and has not been verified against a real Google account. Live social publishing/messaging, cloud computers, account-cookie vaults, external analytics, and extension-store distribution are not implemented or claimed.
