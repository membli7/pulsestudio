# OwedPath

**Leave the job. Not the evidence.** OwedPath is a local-first workspace for keeping a personal wage-case record together as work or location changes. It is a record and preparation tool, not a legal service.

## Why it exists

The companion [problem-first research brief](research/problem-first-brief.md) explains the human failure it targets, the evidence, the alternatives already available, and where the evidence stops. OwedPath is intentionally not a new hours calculator or wage-claim filing system: public tools already cover those jobs. It focuses on recording a case, its milestones, evidence references, and the next handoff in one worker-controlled, portable history.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```powershell
npm ci
npm start
```

`npm start` automatically builds the browser files, then runs the complete React site and Cloudflare Worker locally at <http://127.0.0.1:8787>. The Worker uses local SQLite-backed Durable Objects and does not call the public Cloudflare preview. Local Durable Object data persists under the generated `.wrangler/` directory in this project. Press Ctrl+C to stop the server.

`npm run web:dev` is for frontend-only layout work; use `npm start` for the full-stack app. To check the code, run `npm test` and `npm run test:bundle`.

The optional manual build command is `npm run build`; the browser-loaded files are in `dist/`.

## What works

- Create or unlock an encrypted local workspace with a passphrase. The first-run screen also has a clearly marked fictional example.
- Add cases with a worker-chosen employer label, dates, estimate/currency, current stage, action date, and private notes.
- Record dated events and evidence *references* without uploading source documents.
- Search and filter cases, review upcoming actions, update progress, and print an optional case summary.
- Export and import a portable `.owedpath` backup. The bundle contains encrypted data; another device also needs the passphrase.
- Optionally create a remote sync vault and explicitly upload or retrieve an encrypted copy.
- Use the local copy without internet after the site shell is cached. Sync is opt-in and manual.
- Use the responsive layout on desktop or mobile.

## Privacy and security model

Case data is encrypted in the browser with AES-GCM-256. A passphrase-derived key uses PBKDF2-HMAC-SHA-256 with a fresh 128-bit salt and 310,000 derivation rounds. The remote Worker stores the encrypted envelope only. It does not receive the passphrase or data-encryption key. The API receives a random workspace proof, hashes it, and stores only its SHA-256 digest for access checking. It does not accept a worker's name, email, phone, passport, bank or payroll account, employer login, or original evidence documents. API responses have `Cache-Control: no-store`.

No analytics, advertising pixels, third-party fonts, or remote client-side libraries are included. Optional sync uses the Worker and an SQLite-backed Durable Object. Source records are encrypted before upload. Sync is manual to avoid invisible writes or conflict-merging claims. When switching devices, export and securely transfer the encrypted bundle, unlock it on the other device, then choose which copy to retrieve or upload. Do not edit from two devices simultaneously: the latest explicit upload replaces the remote encrypted copy.

**Keep a separate encrypted backup.** Clearing browser storage removes the local copy. A lost passphrase cannot be recovered by OwedPath; it also cannot decrypt the remote copy. An encrypted backup still needs its passphrase. Evidence references are an index, not a substitute for preserving original documents through a safe, trusted method.

## Safety boundary

This project does not decide whether a worker is legally owed wages, determine applicable deadlines or rules, assess immigration or retaliation risk, provide legal advice, submit claims, contact an employer or authority, or guarantee a result. The information links are starting points only; options and risks depend on the country, work arrangement, status, and case. Seek trusted, local, worker-led advice before taking action where safety or status is uncertain. Avoid recording credentials, identity-document numbers, full home addresses, or details that could expose someone unnecessarily.

## Architecture

- `src/` — responsive React client, encryption, and opt-in API calls.
- `worker/index.js` — Cloudflare entrypoint and Durable Object adapter.
- `worker/core.js` — request router, encrypted-envelope checks, and vault storage logic.
- `wrangler.jsonc` — Worker/static-assets routing and SQLite Durable Object migration.
- `dist/` — built, browser-loaded site files only.
- `research/problem-first-brief.md` — problem, sources, product boundary, and uncertainty.
- `tests/` — unit tests plus in-process API and vault lifecycle tests using a mock SQL adapter. `npm run test:bundle` runs Wrangler's dry-run bundle check without publishing.

The backend schema stores a random workspace's encrypted payload plus a proof digest. File *references* and history are encrypted within that payload; source documents are not stored by the service.

## Temporary preview deployment

Build, then run the isolated temporary deployment:

```powershell
npm run build
npm run deploy:temporary
```

The deploy script runs `npx --yes wrangler@4.102.0 deploy --temporary --name owedpath --compatibility-date 2026-06-24 --assets dist` from a new isolated staging folder. It copies only the Worker, its config and browser-loaded `dist/` files, and uses a fresh profile with Cloudflare credentials cleared. The configured Worker and Durable Object ship alongside `dist/`; that asset folder contains only files served to the browser. This optional temporary deployment is separate from the local `npm start` workflow.

The requested `2026-11-07` compatibility date cannot run with pinned Wrangler `4.102.0`: its bundled local Workers runtime reports support only through `2026-06-24`. OwedPath therefore pins the newest date supported by that exact CLI. The app uses standard APIs available by that date; update the CLI and both date settings if the supported runtime changes.

Temporary deployments require the intended user to claim the account within 60 minutes or the account and deployed resources are deleted. Treat the claim link as private. See [Cloudflare's official instructions](https://developers.cloudflare.com/workers/platform/claim-deployments/).

## Licensing

Original OwedPath source is supplied for this project. Runtime dependencies and their terms remain as published by their authors; see `package-lock.json` and npm package metadata.
