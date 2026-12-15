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

## S3 — Local educational quest flow

- Date: 2026-12-04.
- Input: current Notion User Story Mapping v0.4 and research-draft quest outline fetched 2026-12-04; synthetic image `fixtures/litter-corner-clear.png` in browser checks.
- Implemented one-question-at-a-time Q0 with optional local profile, applicability and safety stops; one active L1–L4 route; draft instructions and criteria labels; evidence text, unknown values, and Blob photos; local resume, persisted waits, safe stop, route result without skill achievement, and explicit local reset.
- The route transition policy is explicitly test-only. It checks recorded candidate evidence for this interface demo; no skill threshold, observation duration, or repeat limit is supplied by the quest fixture. Unknown evidence does not count as complete. Photos are restricted to JPG/PNG/WebP up to 10 MiB and remain local.
- Initial parallel browser run failed in storage-test setup because deleting IndexedDB was blocked while the app had an open connection. The setup now waits for app loading and clears stores transactionally; Playwright uses one worker for the single-profile browser flow.
- An intermediate repeat run exposed an ambiguous Playwright text locator in the unknown-evidence assertion; the locator now selects the exact status text.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:e2e -- --repeat-each=3`: PASS, 18/18 browser runs in Chromium Headless Shell 159.0.8154.6, one worker. Covers optional Q0 profile, full route with unknown evidence, photo/state reload, wait reload and early check, safe stop without photo, and data reset.
- `npm run test:engine`: PASS, 2 files / 17 tests.
- `npm test`: PASS, 3 files / 22 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- Limitation: this step does not provide expert-approved advice, an achievement rule, an AI review, or the automatic diary projection. S4 is next; S5 remains dependent on the blocked real API spike for its real mode.

## S4 — Automatic local diary

- Date: 2026-12-04.
- Input: current Notion User Story Mapping v0.4 (US-20/US-21) and plan S4 fetched 2026-12-04; engine events and synthetic browser data.
- The diary is projected from the stored event stream in chronological order. It shows Q0 answers, action marks, evidence and unknown values, stage results with attempt numbers, waits, blocked early checks, safety/user stops, review status events, and photos linked by evidence ID.
- `npm run test:e2e`: PASS, 7/7 Chromium tests. Verified journal/photo restoration after reload, two distinct test-only attempts after reload, unknown evidence stays visible, and reset removes both the diary and photos.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:storage`: PASS, 2/2 Chromium tests for Blob persistence and failed-write atomicity.
- `npm run test:engine`: PASS, 2 files / 17 tests.
- `npm test`: PASS, 3 files / 22 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- Limitation: the diary is local to this browser and is cleared by the explicit reset. The final review report and consent flow remain S5; no AI call is made.

## S5 — Final review and educational example

- Date: 2026-12-04.
- Input: current Notion `plan.md` S5, `logic.md` section 6, and User Story Mapping v0.4 fetched 2026-12-04; the separate S1a API spike remains blocked as recorded above.
- The review JSON contract accepts only the exact criterion assessments. It rejects unknown or duplicate criterion IDs, duplicate or disallowed evidence references, and non-insufficient statuses without evidence. Report strengths, areas for attention, unknowns, and the summary are built locally from validated criterion statuses; free-form top-level model summaries are rejected.
- The final screen is available after a route completion or stop. Its local example is labeled `Учебный пример, ИИ не вызывался`, generated from a synthetic assessment fixture, and explicitly unrelated to the user's profile, route, and photos. The fixture is reconstructed from a persisted review event after reload. Declining external transfer preserves the route and local event history.
- The real mode is visibly unavailable. No user data or photo is sent, and the browser test observed no external requests while opening the educational example. Duplicate pending engine requests are blocked; failed review status preserves route/skill and permits a later retry. These are local state/contract checks, not a provider/network integration test.
- `npm run test:review`: PASS, 3 files / 24 tests, including contract validation, status-derived report sections, the synthetic example, duplicate request blocking, failed status, and retry.
- `npm test`: PASS, 4 files / 26 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build. An initial build caught a TypeScript error in the deliberately invalid-ID test fixture; the fixture was corrected and the build passed on rerun.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:e2e`: PASS, 7/7 Chromium tests. The initial sandboxed run could not bind `127.0.0.1:4173` (`EPERM`); rerun with local loopback access passed. Verified refusal across reload, sample sections and disclaimer, persisted sample report, and zero external requests for the educational path.
- Limitation: no real GigaChat adapter is enabled or tested. `.env`, API credentials, and a billable-call budget are unavailable; authorization, provider schema behavior, network errors, usage, and deletion remain unverified. The interface does not silently fall back to the educational example.

## S6 — Game interface and responsive review

- Date: 2026-12-04.
- Input: current Notion `plan.md` S6 fetched 2026-12-04; browser state built from synthetic engine events and test-only transition parameters.
- The hero action now points to Q0, the active task, or final review according to route state. The route map shows passed/current/future stages; the result keeps skill status separate and does not award an achievement without an approved criterion. Mobile text sizing was increased for evidence, help text, review sections, and diary entries.
- The first visual-test attempt failed in fixture setup while waiting for the transient empty-store status text. The fixture now clears IndexedDB transactionally and waits for Q0; the targeted visual test then passed 1/1.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers S6_SCREENSHOT_DIR=/private/tmp/spasi-druga-s6 npm run test:e2e -- --repeat-each=2`: PASS, 16/16 Chromium runs. Viewports were 1440×1000 and 390×844. Verified no horizontal overflow on the active task and final review, correct hero destinations, keyboard tab/Enter navigation to the final example, and final review rendering. Screenshots were visually inspected from `/private/tmp/spasi-druga-s6`; they are temporary and not in the repository.
- `npm test`: PASS, 4 files / 26 tests.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- Limitation: visual and keyboard checks cover Chromium at the stated viewport sizes. They do not establish cross-browser behavior or formal accessibility conformance.

## S7 — Acceptance from a clean source copy

- Date: 2026-12-04.
- Input: committed source at `9cf9f7f` exported with `git archive` into `/private/tmp/spasi-druga-s7-clean-9cf9f7f-20261204`; no working-tree files or local credentials were copied. Runtime: Node.js 24.22.2, npm 11.19.1, Chromium Headless Shell 159.0.8154.6.
- `npm ci`: PASS, 54 packages installed from `package-lock.json`. npm printed its install-script approval warning for `esbuild@0.28.2` and `fsevents@2.3.3`; tests and build ran successfully without approving additional scripts.
- `npm test`: PASS, 4 files / 26 tests.
- `npm run test:engine`: PASS, 2 files / 19 tests.
- `npm run test:review`: PASS, 3 files / 24 tests.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:storage`: PASS, 2/2 Chromium tests.
- `PLAYWRIGHT_BROWSERS_PATH=/private/tmp/spasi-druga-playwright-browsers npm run test:e2e`: PASS, 8/8 Chromium tests, including the desktop/mobile layout and keyboard path.
- `npm run build`: PASS, TypeScript and Vite 8.4.1 production build.
- README launch check: `npm run dev` reached Vite 8.4.1 at `http://127.0.0.1:5173/`; `curl -fsS http://127.0.0.1:5173/` returned the Russian HTML shell.
- Blocked acceptance cases: T13 real review and the model-evaluation portion of T14 remain unverified because S1a has no API credentials or budget. The tested educational example is not a substitute for those checks. No provider call was made.

## S1a follow-up — Local GigaChat configuration

- Date: 2026-12-04.
- The local `.env` now has an authorization key, `GIGACHAT_API_PERS` scope, and a selected model configured. Values are intentionally not recorded. `GIGACHAT_ALLOW_BILLABLE_REQUESTS` is `false`.
- `npm run spike:ai`: FAIL before a successful OAuth/model-list response, both sandboxed and with external network permission; sanitized CLI output was `stage: unknown`, `errorCode: network_error`. No file upload or model generation occurred.
- A separate unauthenticated Node 24 request to `https://api.giga.chat/v1/models` failed TLS verification with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`. `curl` to the GigaChat API host and the Gosuslugi certificate portal also reported an untrusted issuer; requests to `developers.sber.ru` and `www.google.com` returned HTTP 200.
- [Official GigaChat certificate guidance](https://developers.sber.ru/docs/ru/gigachat/certificates) says the Ministry of Digital Development root certificate is required and documents `NODE_EXTRA_CA_CERTS` for Node.js. TLS verification was not disabled.
- Limitation: the real UI mode is not connected to an API adapter. Restarting Vite only serves the existing educational UI. Full multimodal smoke testing also remains gated by the false billable-request flag; no spending was authorized or incurred.

## S1a follow-up — Authorized GigaChat smoke attempt

- Date: 2026-12-04.
- Input: local GigaChat credentials and model configuration (values omitted), two synthetic PNG fixtures, and the user's authorization for one smoke test. `GIGACHAT_ALLOW_BILLABLE_REQUESTS=true` was supplied only to this process; `.env` was not modified. `NODE_USE_SYSTEM_CA=1` enabled the macOS system certificate store while keeping TLS verification enabled.
- `NODE_USE_SYSTEM_CA=1` unauthenticated GET to `https://api.giga.chat/v1/models`: FAIL, `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`.
- `NODE_USE_SYSTEM_CA=1` unauthenticated GET to `https://ngw.devices.sberbank.ru:9443/api/v2/oauth`: FAIL, `SELF_SIGNED_CERT_IN_CHAIN`.
- `NODE_USE_SYSTEM_CA=1 GIGACHAT_ALLOW_BILLABLE_REQUESTS=true npm run spike:ai`: FAIL at the first OAuth request; sanitized CLI result was `stage: unknown`, `errorCode: network_error`. No token or model list was received, no synthetic images were uploaded, and no generation or billable request was made.
- [Official GigaChat certificate guidance](https://developers.sber.ru/docs/ru/gigachat/certificates) requires the Ministry of Digital Development root CA for the OAuth and API TLS connections and documents `NODE_EXTRA_CA_CERTS` for Node.js. The [official Sber certificate installation guide](https://developers.sber.ru/help/certificates/how-to) directs users to download certificates from Gosuslugi and warns that certificate names alone do not establish authenticity. No certificate was available locally, so no certificate was installed and no TLS checks were bypassed.
- Limitation: a locally available root CA from the official Gosuslugi source is required before retrying the one-shot smoke test. The app UI remains educational-only; the repo has no live GigaChat app adapter.

## S8 — Карта квестов, модальное задание и дневник-альбом

- Date: 2026-12-11.
- Input: current Notion `logic.md`, `plan.md`, User Story Mapping and Grill-me decisions fetched 2026-12-11; synthetic engine events and `fixtures/litter-corner-clear.png`. No personal user data or real AI credentials were used.
- Runtime: Node.js 24.22.2, npm 11.19.1, Motion 15.0.2, Chromium Headless Shell 159.0.8154.6. The shared shell defaults to Node 23.3.0; project commands used the pinned runtime in `/private/tmp/node-v24.22.2`.
- `PATH="/private/tmp/node-v24.22.2/bin:$PATH" npm ci`: PASS from the pinned lockfile. npm printed an install-script approval warning; no additional scripts were approved.
- `PATH="/private/tmp/node-v24.22.2/bin:$PATH" npm test`: PASS, 4 files / 26 tests.
- `PATH="/private/tmp/node-v24.22.2/bin:$PATH" npm run build`: PASS, TypeScript and Vite 8.4.1 production build (570 modules transformed).
- `PATH="/private/tmp/node-v24.22.2/bin:$PATH" npm run test:e2e`: PASS, 11/11 Chromium tests. Existing S7 route, storage and review flows remain green. Also verified mobile 390×844: one entry per page; desktop 1440×1000: two entries per spread; ArrowLeft/ArrowRight/Home/End; a 39 px swipe is ignored, a 45 px horizontal swipe changes page, a vertical swipe is ignored, and navigation stays within bounds. A synthetic photo Blob renders as a scrapbook sticker.
- The browser checks also confirmed demo-password absence from local/session storage after reload, the safety stop inside the step modal without a photo, keyboard focus/hover preview on locked map nodes without opening them, no horizontal overflow at both viewports, and still cat/modal presentation with `prefers-reduced-motion: reduce`.
- The educational final-review test observed zero external requests. The UI displays `Реальное ИИ-ревью не подключено; данные не отправляются` and `Учебный пример, ИИ не вызывался`; no real model call or fabricated real-review result occurred.
- `PATH="/private/tmp/node-v24.22.2/bin:$PATH" S8_SCREENSHOT_DIR=/private/tmp/spasi-druga-s8 S6_SCREENSHOT_DIR=/private/tmp/spasi-druga-s8 npm run test:e2e`: PASS, 11/11. Login, modal, scrapbook and photo-sticker screenshots were visually inspected from temporary storage; no screenshots were added to the repository.
- Limitation: the login is a tab-scoped demo placeholder, not account authentication. Real GigaChat/API behavior, provider data retention, model quality, and expert validation remain unverified and are not represented as working features.

## Design sync and independent review — 2026-12-15

- Date: 2026-12-15.
- Scope: documentation, design artifacts and OpenCode agent configuration only. Product code, tests, `data/quest.json`, `README.md` runtime instructions and provider integration were not changed for S9 (S9 remains planned, not implemented). Current code still reflects the historical S8 slice from `3786c96`.
- Notion sync via Notion MCP: `logic.md` §5/§8/§9, USM US-04/US-06/US-20 + sync note, `plan.md` status/P3 note/S9 section, Grill-me D-015 clarification, Visual Design §7 Pinterest MCP status, Product Design Review sync-status note updated 2026-12-15; each page was re-fetched and checked for the inserted headings.
- Design artifacts added: `docs/design/design.md` (palette/contrast/type/motion draft), `docs/design/references/` (18 selected Pinterest references with gallery and catalog), `docs/design/proposals/` (three 390×844 directions with PNGs and static HTML/CSS; baseline S8 PNGs). Contrast values were calculated with WCAG relative-luminance formula; no browser visual regression suite was executed for proposals.
- Independent `chief-reviewer` audit (read-only subagent; Notion + repository static reading + git history; runtime tests were not re-run by reviewer): verdict `CHANGES REQUIRED`; external gates `BLOCKED` (expert validation, real GigaChat/T13–T14, D-015 login decision, design-gate approval). Confirmed P1 findings: current S8 still exposes locked-step names/descriptions/previews in DOM/aria/hover/mobile; diary remains an event-log projection instead of curated milestones; desktop two-column/two-page layout and modal step remain instead of single mobile viewport/full-screen step; safety stop is below the scrollable step content and focus is not trapped; `tokens.css`/Golos/approved references/contrast and 44×44 targets are not implemented, with raw hex still in `styles.css`. P2 findings: demo email/password vs D-015 open decision; fixture-bound review contract and absent server/harness/eval; new motion parameters not implemented; stop/limit UI status derivation issue; outdated S8 tests; generic safety wording awaiting expert-approved red flags.
- Supporting review note: reviewer's P3 claim that `mockups.css` has no Golos Text connection is inaccurate — `docs/design/proposals/mockups.css:1` imports `@fontsource-variable/golos-text@5.3.1` from jsDelivr; the mockups do depend on network for that font. Documentation follow-ups from the review were applied to `AGENTS.md` (S0–S9, unapproved direction wording) and `README.md` (demo login/D-015 note).
- Commands not run on 2026-12-15: `npm test`, `npm run build`, `npm run test:e2e` — no product code changed; previous S8 results remain valid only for the S8 code, not for the synced S9 requirements.
- Limitation: documentation synchronization does not make current code compliant with S9; implementation requires owner decisions (D-015, design gate/etalons) and new acceptance tests.
