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

## S9 — независимая QA-проверка интерфейса, 2026-12-15

- Date: 2026-12-15.
- Input/fixtures: synthetic `fixtures/litter-corner-clear.png` (2 369 bytes); browser states built from synthetic engine events with explicitly test-only parameters (`TEST ONLY — not a product or veterinary rule`, including test-only max-attempts and wait parameters); no personal data, real photos, or provider credentials were used. Runtime actually used: shell default Node.js v23.3.0 / npm 11.17.0 (not the pinned Node 24.22.2), Playwright 1.65.2, Chromium Headless Shell, owner's Vite server at `http://127.0.0.1:4173` reused with `PW_REUSE_EXISTING=1` (not killed). The owner's mediator at `127.0.0.1:8787` was left untouched.
- Network isolation: all e2e runs registered `page.route` handlers for `**/api/review`, `**/api/health`, `**/api/comment`, and `**/api/story` in `tests/helpers.ts`; no real external provider or live `/api/review` call was made by tests. Default mock responses were local JSON; `review` default returned 500 unless a test installed a scenario handler. The live browser test also asserted zero non-`127.0.0.1` HTTP(S) requests in the login/educational/decline paths.
- Test changes (QA-owned files only; no product code changed by QA): updated `tests/flow.spec.ts`, `tests/storage.spec.ts`, `tests/ui.spec.ts`, `tests/visual.spec.ts`, added `tests/helpers.ts`. Coverage added: new map/stages/Q0/step navigation and selectors; optional Q0 profile skip; one-question Q0 with back/Escape focus return; Q0 not-applicable and safety stops; full educational route through single step screens; unknown evidence recorded and then clarified; observation-wait reload and early check; safe stop without photo visible without scrolling on every step view at 320 px; locked future quests and locked stages with no names/descriptions/criteria/materials in DOM/ARIA/hover/Tab; absence of old rationale/criterion/full evidence-list blocks and one action per screen; curated diary card counts 6/3/3, repeated-attempt aggregation, reload idempotence, photo stickers, text-only cards, desktop one entry per page, reset clearing both projections; demo login password forgotten and demo-only labels; normal breathing/trail animations and reduced-motion static statuses; mocked real-AI review consent/decline zero calls, health unconfigured/unreachable/retry, pending/success with three report sections and payload minimization, explicit errors with retry and no silent educational fallback, foreign-snapshot rejection, in-flight response ignored after reset, and reset clearing stored report.
- `npm test`: PASS, 9 files / 107 tests.
- `npm run build`: PASS, TypeScript + Vite production build; Vite reported only the known chunk-size warning (JS bundle 537.85 kB > 500 kB).
- `PW_REUSE_EXISTING=1 npm run test:e2e`: FAIL, 25 passed / 1 failed (26 tests total, ~3.4 min). Failed `tests/visual.spec.ts:149` — "Q0 screen respects single viewport and focus return on mobile, 320 px and 200% zoom": at viewport 195×422 (200% zoom emulation) the Q0 applicability screen's `.step-scroll` has `clientWidth: 195` and `scrollWidth: 222`; the three `.choice-card` labels measure 214 px wide (right edge 222 px) because long words in the applicability answer labels do not fit/wrap within the 195 px content width. This is a product layout defect in `src/ui/**` (Q0 screen / `.choice-group` / `.choice-card` styles), not a test setup issue; the test was left failing rather than weakened. All other 25 e2e tests passed, including `tests/storage.spec.ts` in the same run.
- `PW_REUSE_EXISTING=1 npm run test:storage`: PASS, 2/2 tests.
- `PW_REUSE_EXISTING=1 npx playwright test tests/flow.spec.ts -g "real AI review errors are explicit" --repeat-each=3`: FAIL, 2 passed / 1 failed. In the failing repeat, after the first mocked provider error, clicking «Повторить» with a fast-failing network request returned to the review home screen with the status `Сначала начните итоговое ревью.` instead of showing the explicit network-error screen (`Не удалось связаться с сервером ревью. Проверьте, что сервер запущен.`). The same test passed in the full e2e run, so this is an observed intermittent race in the retry/error-state handling in `src/ui/App.tsx` (pending/`REVIEW_FAILED` effect around the review pane), not a deterministic pass. Exact failure snapshot is in the generated Playwright error context for that repeat; no test assertion was loosened.
- Substantial observations/limitations:
  - Minor state-label inconsistency in `src/ui/App.tsx`: after clarifying a previously unknown evidence kind whose stage is still `awaiting_evidence`, the step screen visibly shows «Проверка шага» and the «Проверить шаг» button (correct user flow, unknown is not treated as complete), while the step container's `data-step-view` attribute remains `awaiting_evidence` instead of `check`. The full-route test asserts the visible check screen and button behavior; this attribute mismatch is recorded for frontend awareness.
  - New AI surfaces appeared during this QA pass beyond the review scope described in the task: `StepNoteCard` calls `/api/comment` on Q0/action/evidence screens and `QuestStoryCard`/story screen calls `/api/story` on first entry to the main quest. They were mocked in e2e to prevent external provider traffic and exercised only indirectly (navigation through story continue and step rendering); their content validation, static fallback behavior on provider errors, and product fit were not independently acceptance-tested here.
  - Documentation/scope contradictions observed against the running code: `README.md` (lines 35–39) still says the interface has no real AI calls, real review is not connected and the final screen shows the old «не подключено» placeholder, while the running UI now contains real review client/health/consent/success/error panes, `/api/comment` step hints, and `/api/story` intro; `AGENTS.md` says AI is not present in Q0 or the modal task, while `StepNoteCard` calls the comment endpoint on Q0/step screens. `docs/harness.md` already documents `/api/comment` and `/api/story`. These contradictions need owner/frontend reconciliation and are not resolved by QA.
  - Not verified in this run: live provider/Cloud.ru calls or T13–T14 real model quality (intentionally mocked; blocked/unverified as before), expert validation, cross-browser behavior, formal accessibility conformance audit, automated contrast calculation, pixel-diff visual baselines, or manual screenshot inspection (no screenshot directory env was set; visual checks were programmatic viewport/overflow/focus/reduced-motion/DOM assertions).
  - The new e2e tests rely on 30 s default per-test timeouts; the flaky retry scenario above is documented rather than hidden by retries or loosened assertions.

## S9 final integration and real GigaChat smoke — 2026-12-15

- Date: 2026-12-15.
- Scope: S9 UI delivered (parallel root quest map with locked placeholders «Шерсть вокруг!» / «На улице», sequential L1–L4 stages, story intro first time + replay button, one-action-per-screen step flow, guaranteed safe stop, curated diary, unified 390×844 viewport with desktop phone frame, Hachi Maru Pop / Unbounded / Nunito / Caveat self-hosted fonts, tokens.css, motion/reduced-motion, demo login remains demo-only per D-015). Real AI layer delivered on Cloud.ru Foundation Models: `/api/review` with consent/contextual validator/EXIF stripping, `/api/comment` and `/api/story` with structured output; old Sber OAuth flow removed.
- QA findings from the earlier S9 entry were fixed by frontend and re-verified: Q0 200% zoom layout now fits 195 px without horizontal overflow; real-review retry race no longer resets to «Сначала начните итоговое ревью»; `data-step-view` matches the visible check screen after unknown evidence clarification. Focused checks: `tests/visual.spec.ts` PASS 3/3; `tests/flow.spec.ts -g "real AI review errors are explicit" --repeat-each=5` PASS 5/5.
- Final commands run by main agent on 2026-12-15 (Node v23.3.0 shell runtime, Chromium Playwright, Vite dev server on 127.0.0.1:4173 reused):
  - `npm test`: PASS, 9 files / 107 tests (after setting Vitest testTimeout/hookTimeout to 15 s in vite.config.ts; one earlier full-suite run hit a 5 s timeout in a loopback server test under load, focused rerun passed before timeout adjustment).
  - `npm run build`: PASS (`tsc -b` + Vite, 588 modules; only warning JS chunk 538.14 kB > 500 kB).
  - `PW_REUSE_EXISTING=1 npm run test:e2e`: PASS 26/26 (flow 12, storage 2, ui 9, visual 3, ~2.3 min). All e2e AI routes were mocked; no external provider call from tests.
  - `node --import=tsx src/review/eval-runner.ts` / `npm run eval:review`: PASS offline 20/20, modelCalls 0.
  - `GET /api/health` via Vite proxy 127.0.0.1:4173 and direct 127.0.0.1:8787: provider configured, apiKeyConfigured, model GigaChat/GigaChat-4-708B-A41, comment.available true, story.available true; no key or base URL leaked.
- Real Cloud.ru GigaChat live smoke (model requested `GigaChat/GigaChat-4-708B-A41`, response model `GigaChat-4-708B-A41B:1.2.17.11`; metadata cost 0/0; key never printed):
  - `/api/review` spike via `GIGACHAT_ALLOW_BILLABLE_REQUESTS=true node --env-file-if-exists=.env --import=tsx scripts/spike-ai.ts`: PASS, 2 synthetic PNG fixtures, `json_schema` accepted, finishReason stop, usage 2811 prompt / 543 completion / 3354 total tokens, latency ~34477 ms, requestId `7b6601cd-a6cd-46e3-b4bf-e98fb4907ff0`; criterion statuses C01 supported(E01), C02 needs_improvement(E04), C03 insufficient, C04.1 supported(E02), C04.2 insufficient, C04.3 supported(E02). Note: metadata says input_modalities ['text'], but image data URLs were processed in live calls; this is a verified discrepancy, not a guarantee of vision quality.
  - `/api/comment` live: L1 returned 105-char comment with 💩 (usage 631/916/1547, latency 11046 ms); L2+tray_photo had transient 429 then returned 81-char comment with 💩 (usage 646/902/1548, latency 9182 ms). Structured output `json_schema` `{text}` confirmed in requests.
  - `/api/story` live: valid structured response title «Тёплый путь к уютному уголку», 2–3 short sentences with 🏡, `json_schema` `{title,text}` accepted; latency ~15.7 s in isolated smoke and ~22–28 s through UI/server. One earlier server call returned placeholder `title:"test" text:"test"` (structurally accepted, 429-like provider quirks/transient unknown); after server restart valid story returned. Limitation: structural/lexical validation does not guarantee semantic quality; monitor/consider placeholder heuristic.
- Documentation and agent setup: AGENTS.md/README.md updated for Cloud.ru GigaChat, three bounded AI roles (short comments, story intro, final review with consent), one-action S9 UI and local server commands; `.opencode/agents/` subagents configured; `docs/harness.md`, `prompts/reviewer.md`, `prompts/coach.md`, `prompts/story.md`, `fixtures/eval/` (20 cases) added.
- Limitations/blockers: expert veterinary validation still absent (educational synthetic content only); real provider data-retention policy was not verified and deletion is not promised; provider rate limits/transient 429 and slow responses occur; cross-browser and formal a11y/contrast audits and pixel-diff baselines not run; live provider calls were not part of e2e (mocked) and T13/T14 expert-level model evaluation remains separate; no Notion update for post-sync UI/AI changes was performed in this entry unless recorded separately.

## S9 late correction — static story/hints, photo checklist feedback — 2026-12-15

- Date: 2026-12-15 (late evening).
- Owner decision: remove GigaChat from quest story intro and in-quest step/evidence comments because responses are slow; use pre-written static copy shown immediately (emojis like 💩 allowed for litter/toilet/cleaning themes). Keep GigaChat only for final photo/evidence analysis and recommendations via `/api/review` after explicit consent.
- Implemented: `src/ui/story-client.ts` now exports prepared `staticQuestStory` («Тёплый путь к уютному уголку», 2–3 sentences with 🏡) and seen/replay persistence; `QuestStoryCard` renders immediately without loading/network (`data-story-source="static"`), still shown first time with «История» replay button. `StepNoteCard` renders static short hints from `src/ui/stepCopy.ts` immediately (`data-comment-source="static"`), no fetch/loading/cache. Added checklist items on «Отметка по условиям места» (Тихое место; Свободный доступ к лотку; Отдельно от еды и воды; Достаточно ресурсов) with heading/button preserved, and a shared photo-saved note on following evidence screens: «Фото сохранено. GigaChat рассмотрит его в финальном ревью после вашего согласия.».
- Backend cleanup: removed `/api/comment` and `/api/story` routes/services/prompts/tests (`server/comment-service.ts`, `server/comment-context.ts`, `server/story-service.ts`, `server/story-context.ts`, `src/review/comment.ts`, `src/review/comment.test.ts`, `src/review/story.ts`, `src/review/story.test.ts`, `prompts/coach.md`, `prompts/story.md`, `src/ui/comment-client.ts`); `/api/health` now returns only status/service/provider; `docs/harness.md` updated to state story/hints are static and GigaChat is review-only. `README.md`/`AGENTS.md` updated accordingly. `pnpm`/package scripts unchanged; no new dependencies.
- Commands run on 2026-12-15 after correction (shell Node v23.3.0, dev server 127.0.0.1:4173 reused, review server restarted on 127.0.0.1:8787):
  - `npm test`: PASS, 7 files / 72 tests (comment/story test files removed with endpoints).
  - `npm run build`: PASS (`tsc -b` + Vite 8.4.1; 587 modules; only chunk-size warning 534.89 kB > 500 kB).
  - `PW_REUSE_EXISTING=1 npm run test:e2e`: PASS, 26/26 (flow 12, storage 2, ui 9, visual 3).
  - `GET /api/health` via 4173 proxy after restart: status ok, provider configured, model GigaChat/GigaChat-4-708B-A41, no key/base URL exposed; no comment/story fields.
- Not run after correction: new live Cloud.ru review/comment/story smoke (comment/story endpoints intentionally removed; live review smoke from earlier entry remains valid as provider smoke, UI real-review e2e uses local mocks). Existing `/api/review` live smoke facts are recorded above.
- Limitation: story/step hints are now static educational draft copy, not AI-generated and not expert-approved; expert validation and provider retention policy remain open.

## UX review fixes and real review regression — 2026-12-15

- Date: 2026-12-15 (evening).
- UX report: `docs/ux/ux-review-2026-12-15.md` (commit 2a4ee46); independent `ux-tester` tested live UI 390×844/320×568/1440×1000/reduced motion against Notion interview base (Юля, Вероника), found P0/P1/P2/P3. Real UI test used owner-approved test tray photo; two live `/api/review` calls from that UX run returned 502 `review_validation_failed`.
- Root cause of 502 found by `ai-engineer` and fixed without weakening validation: context sent to model previously omitted per-criterion `allowed_evidence_ids`, so with multiple photos the model mixed evidence kinds (e.g. `C02` referenced `tray_photo` instead of `location_photo`). `src/review/context.ts` now provides shared `evidenceMatchesCriterion`/`allowedEvidenceIdsForCriterion`; `build-payload.ts` sends exact allowed IDs per criterion plus explicit instruction not to move IDs between criteria; `prompts/reviewer.md` sharpened grounding (no invented facts from generic notes); `server/review-service.ts` logs safe `issueCodes` on validation failure; regression tests cover full realistic payload (3 photos + 7 evidences) and old X01–X04 remain rejected.
- Live regression after fix (same UI-like payload: 3 synthetic photos, 7 evidences): HTTP 200, model `GigaChat-4-708B-A41B:1.2.17.11`, usage 5090 prompt / 648 completion / 5738 total, latency 9674 ms, requestId `555d4fc9-8e92-46ca-8e7a-440d05239aa0`, photosSent 3, statuses C01 supported, C02 supported (correct location ID), C03/C04.1/C04.2/C04.3 insufficient. Before fix same payload reproduced 502 with issues `C02.evidence_ids.invalid_reference`, `C02.required_evidence_kind_missing:location_photo`.
- UI P0/P1 fixes delivered in `src/ui/**` (no engine/quest changes): Q0 safety no preselected «Не знаю» and explicit warning if unknown/no choice; new `src/ui/photo-pipeline.ts` validates magic bytes JPEG/PNG/WebP + HEIC/HEIF detection by `ftyp` + decode check, rejects HEIC under `.jpg` with clear message and no saved evidence, compresses valid photos >2 MiB to ≤2 MiB on canvas for review (≤2 MiB unchanged), shows preview/name/size on `photo-saved-card`, step evidence summary on check screen (`step-evidence-summary`), review consent summary (`consent-summary`); review error screen adds «Открыть учебный пример», «К режимам ревью», «Не повторять» and explanation «Это не связано с вашими ответами…»; top «Стоп» opens `alertdialog` confirmation, bottom help stop remains immediate, all stopped outcomes include short veterinary-help reminder; unknown evidence yields honest «Есть неизвестные свидетельства» with missing item names and revisiting hint, no contradictory «можно оставить» when hidden; checklist uses neutral numbered markers and instruction to press «Отметить».
- Commands run by main agent on 2026-12-15 after both fixes (Node v23.3.0 shell, dev server 4173 reused, review server restarted on 8787):
  - `npm test`: PASS, 7 files / 75 tests.
  - `npm run build`: PASS (`tsc -b` + Vite, 588 modules; only chunk-size warning 546.14 kB > 500 kB).
  - `PW_REUSE_EXISTING=1 npm run test:e2e`: PASS 26/26.
  - `node --import=tsx src/review/eval-runner.ts`: PASS offline 20/20 (from ai-engineer verification); `npm run test:review` 62 PASS.
- Not addressed in this pass (remain from UX report): replacement of already recorded evidence/answers (requires engine/product decision), P2/P3 hierarchy/copy polish (story after Q0, root map single dominant CTA, profile chip, reset toast, empty diary hint, demo email validation, exact consent list names beyond count/photos etc.), full live UI successful review run after fix, axe/VoiceOver/iOS Safari, expert validation, provider retention policy. The direct live test photo review earlier showed semantic misrecognition risk (model called cramped space «свободным подходом») despite structural validity; monitor quality.
