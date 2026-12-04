# Verification log

Only executed checks and observed results are recorded here.

## S0 — Repository scaffold

- Date: 2026-12-04.
- Input: current MVP v0.4 `plan.md` and `logic.md` from Notion; local fixture `data/quest.json` is synthetic and marked `educational_draft` / `expertApproved: false`.
- Runtime: Node.js 24.22.2, npm 11.19.1. Node archive SHA-256 matched the official `SHASUMS256.txt` entry. The shared shell defaults to Node 23.3.0; checks below used the pinned runtime extracted under temporary storage.
- `npm ci`: PASS, 45 packages installed from `package-lock.json`.
- `npm test`: PASS, 1 file / 2 tests.
- `npm run build`: PASS, TypeScript build and Vite 8.4.1 production build.
- `npm run dev -- --port 4173 --strictPort` + local `curl http://127.0.0.1:4173/`: PASS, Vite served the Russian HTML shell over loopback.
- `npm audit --json`: PASS after retrying with registry access, 0 vulnerabilities. The initial sandboxed attempt returned `ENOTFOUND` for `registry.npmjs.org`.
- Limitation: this scaffold does not yet implement the Q0/quest workflow or real GigaChat calls.

## S1a — GigaChat API spike

- Date: 2026-12-04.
- Input: two generated flat-color PNG fixtures (`fixtures/litter-corner-clear.png`, `fixtures/litter-corner-bowl.png`); no personal data. Criteria and evidence IDs are a smoke-test contract from the current EXP-02 draft, not expert-approved rules.
- References checked: [GigaChat authorization](https://developers.sber.ru/docs/ru/gigachat/api/reference/rest/gigachat-api), [models endpoint](https://developers.sber.ru/docs/ru/gigachat/api/reference/rest/get-models), [file upload/delete](https://developers.sber.ru/docs/ru/gigachat/guides/working-with-files), [structured output](https://developers.sber.ru/docs/ru/gigachat/guides/structured-output). The CLI uses HTTPS and blocks redirects.
- `npm run fixtures:generate`: PASS, created two synthetic illustrations. The clear-tray fixture was visually inspected; no personal image or pet is present.
- `npm ci`: PASS, 51 packages installed from the updated lockfile.
- `npm test`: PASS, 2 files / 7 tests, including exact criterion IDs, duplicate IDs/references, valid evidence links, and evidence requirements for non-insufficient assessments.
- `npm run build`: PASS, TypeScript checks include `scripts/spike-ai.ts`.
- `npm audit --json`: PASS, 0 vulnerabilities across 121 dependencies.
- `npm run spike:ai`: BLOCKED, exit code 2; `.env` absent, `GIGACHAT_AUTHORIZATION_KEY` and `GIGACHAT_SCOPE` missing, `apiCalls: 0`.
- Not verified because of the missing local credentials: token authorization, accessible model list, image upload, multi-image generation, provider JSON-schema compatibility, usage, duration, and file deletion. No model or usage is claimed.
- The CLI requires `GIGACHAT_ALLOW_BILLABLE_REQUESTS=true` before image upload/generation. No API budget was provided, so the live generation path was not enabled.

## S1b — Local browser persistence

- Date: 2026-12-04.
- Input: synthetic session state and a synthetic PNG byte sequence; no personal or pet data.
- Runtime: Node.js 24.22.2, npm 11.19.1, `@playwright/test` 1.65.2, Chromium Headless Shell 159.0.8154.6.
- `npm ci`: PASS, 54 packages installed from the lockfile.
- `npm test`: PASS, 2 files / 7 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npx playwright install chromium --only-shell`: PARTIAL, Chromium Headless Shell downloaded; the subsequent FFmpeg download stalled and the command was interrupted (exit 130). The installed browser launched successfully in the check below.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:storage`: PASS, 2 tests in Chromium. Verified state and exact Blob bytes survive page reload, clear removes both stores, and a DataCloneError on a new session aborts the transaction, returns an explicit unsaved error, and retains the prior session and photo.
- `npm audit --json`: PASS, 0 vulnerabilities across 124 dependencies.
- Limitation: the storage module is implemented and browser-verified; the current app shell does not yet call it from user-facing flows.

## S2 — Versioned quest and deterministic engine

- Date: 2026-12-04.
- Input: current Notion `logic.md` v0.4 and `plan.md` fetched 2026-12-04; `data/quest.json` version `0.4.0-educational`.
- The fixture records the single L1–L4 order and candidate evidence kinds. Observation duration, repeat limit, and achievement criteria remain `null` pending expert review. Test-only engine parameters are injected in unit tests with an explicit non-product label.
- `npm run test:engine`: PASS, 2 files / 15 tests. Covers schema/version checks, optional Q0 profile, applicability and safety stops, safe stop without evidence, injected-clock wait, unknown outcomes, same-stage repeat and test-only limit, and independent route/skill/review states.
- `npm test`: PASS, 3 files / 20 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- Initial `npm run test:e2e`: FAIL, one Playwright case lost its page execution context during `beforeEach` database reset. Test setup now resets IndexedDB directly before each case.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:e2e -- --repeat-each=5`: PASS, 10/10 browser runs in Chromium Headless Shell 159.0.8154.6.
- Limitation: S2 delivers the validated fixture and pure engine; the user-facing quest flow is still the next S3 step. The GigaChat K1 gate remains blocked by missing local credentials, so this engine work is educational and does not depend on real review.
