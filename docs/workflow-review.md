# OpenTabs workflow and learning review

The local review branch is `ShauryaKesarwani/overnight-memory-retrieval`, based on `5add23d`. All forms, documents and captured fields used synthetic data. Browser fixtures used disposable profiles and local mock providers. No personal résumé, live submission, paid provider, deployment, push or PR was involved.

## Changes and evidence

1. **[College, work and survey forms](form-workflows.md)** (`3151a0d`). Chromium and Firefox each completed 28 scripted decisions with zero final-button clicks, submit events or network submissions. Repeat labels now include their field groups in reviews. Cases included a changed group, missing GPA, ambiguous city, native dropdowns, dates, radio buttons, checkboxes, textareas and two résumé versions. Both a native field and a drop area backed by a native input delivered the exact selected bytes. The driver advanced the college and work steps as a user. Custom drop-only widgets, OS file pickers and live forms remain untested.
2. **[Instructions, personality and journal](learning.md)** (`cdf25a6`, `b756519`, `e4c0b2b`). Repository instructions guide contributors. The runtime prompt comes from the agent loop, with separate user style, instructions and matching skills. Settings → Memories controls personality and review every 2, 4, 6, 8 or 10 completed turns. Four remains the default and existing disabled learning stays disabled. Profile, requested new-tab suggestions and activity recording have separate opt-ins. Dated work notes and coarse activity stay local. Search returns five notes per page, with limits of 100 notes and 500 characters each. The [Hermes source review](hermes-reference.md) compares its [pinned guide](https://github.com/NousResearch/hermes-agent/blob/6e15a08321c9e43ba9409bd292e1f6d792d9389a/apps/docs/content/en/user-guide/features/memory.md), compact snapshots, ten-turn review trigger and separate SQLite history search. OpenTabs adopted bounded retrieval and configurable review without automatic remote reviews or journal injection.
3. **[Learning controls and deletion](learning.md#persistence-and-deletion)** (`b756519`, `2b7890f`, `e4c0b2b`). Right-click the extension icon, choose **Learning controls and commands** and run `block` for the displayed host or `block example.org`. Pause takes priority, then host blocks including subdomains, then an optional allow list. These controls grant no site access. The extension page accepts explicit input only. The Chromium fixture exercised that page directly, two profile restarts, correction, deletion, repeated signals, journal removal, competing résumés, backing file deletion, mid-turn exclusion and a simulated outage. Removing a shared fact stopped the retry. Page text and generated choices did not become durable facts. Previously sent requests, chat messages and downloads remain separate. Native menu activation and a real private window still need checks.
4. **[Screenshot requests and recovery](screen.md)** (`c123586`, `9d0bbc2`). Chromium returned the [masked 1280 × 800 sample](screen-sample.png) of 51,159 bytes. The test checked PNG dimensions, pixels and equality to the single approved send. Denial, decline, mocked revocation, a tab switch, route change, failed request, lost edit acknowledgement and worker termination during attachment produced no unauthorized retries. Firefox denied capture without a gesture and returned a masked 1152 × 836 PNG with toolbar activation. The headed test used a disposable copy with its popup removed to isolate the grant. Real idle suspension invalidated approvals. Capture is limited to the visible tab. Review ordinary text and unusual page layouts before sharing because masks have limits.
5. **[Document recovery](documents.md#backup-and-recovery)** (`d31bab8`). The v1 archive is unencrypted. It excludes provider credentials, settings, file handles, sharing grants and reviewed résumé fields. Restore validates the entire archive before one transaction, skips exact duplicates, retains changed versions and requires reference reselection. Usage and available quota estimates are visible. Both engines passed storage tests including malformed inputs and rollback on simulated quota failure. Chromium also downloaded and restored through Settings in a fresh profile. Native Firefox import, large libraries and real disk exhaustion remain untested.
6. **[Tab context and unloading](tabs.md)** (`ad54aa6`, `5afebbd`, `bd53e2a`). The live task page occupies one slot even with missing metadata. The other nine slots use eligible loaded tabs in that window, newest positive `lastAccessed` first. Missing timestamps follow known ones in query order. The [Chrome Tab](https://developer.chrome.com/docs/extensions/reference/api/tabs#type-Tab) and [Firefox Tab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/Tab) references describe the field. Explicit paged search can request marked unloaded matches. Both native fixtures observed pages of 9, 9 and 1 other tabs. A draft and muted video stayed loaded. Ambiguous titles prompted a question before a separate approval. Only the chosen static page unloaded, with native readback. Uncertain checks skip the action. Hidden state and changes between check and native call remain limitations.
7. **[Resumable onboarding](onboarding.md)** (`67b80e5`). Seven steps cover provider, voice or chat, shortcut, optional access, import, practice, privacy, learning and documents. The offline sample needs no credentials. Both browsers passed reload checks and Chromium also passed a full restart. The WebAssembly Linux idea is only a future [TODO](../TODO.md).
8. **Integrated validation.** Typecheck, 70 of 70 tests, both builds and 17 of 17 mock benchmark scenarios passed. The last benchmark run measured 777 ms at p50 and 7,697 ms at p95. These timings describe local scripted tasks only. Firefox lint reported zero errors, zero notices and nine generated-code warnings involving evaluation and variable assignment. The Chromium assistant fixture used synthetic audio and a stand-in import page. Native optional permission and Firefox data-consent dialogs, Zen, a physical microphone, signed-in imports, live providers and OS crashes remain outside these checks.

## Review and reproduce

Use Node 26.15.1, Playwright 1.59.1 on `NODE_PATH` and the [browser fixture setup](resume-workflow.md#reproduce). The Linux runs used Chromium 147.0.7727.0 and Firefox 148.0.2. Set `FIREFOX_BIN` to Firefox, `CHROME` to full Chromium and `SHELL_BIN` to the Chromium headless shell. Run the suites sequentially. Earlier concurrent browser runs timed out on this host. Run the headed Firefox check with a display and press Alt+Shift+O on the fixture prompt. The test here used Xvfb and a simulated keyboard shortcut.

```sh
git log --oneline 5add23d..HEAD
git diff --stat 5add23d..HEAD
git diff --check 5add23d..HEAD
export GOMAXPROCS=2 RAYON_NUM_THREADS=2
npm run typecheck
CHROMIUM_BIN="$SHELL_BIN" npm test
npm run build
npm run build:firefox
npm run lint:firefox
node scripts/benchmark.mjs 1
node tests/assistant.chromium.mjs
node tests/learning.chromium.mjs
node tests/resume.chromium.mjs
node tests/screen.chromium.mjs
node tests/suspension.firefox.mjs
node tests/suspension.firefox.mjs --toolbar
node tests/documents.chromium.mjs
node tests/documents-backup-ui.chromium.mjs
for engine in chromium firefox
do
  node tests/documents-backup.browser.mjs "$engine"
  node tests/form-workflows.browser.mjs "$engine"
done
CHROMIUM_BIN="$CHROME" node tests/tabs.browser.mjs
node tests/tabs.browser.mjs firefox
node tests/onboarding.chromium.mjs
node tests/onboarding.firefox.mjs
```

## Work allocation

Six helpers worked in separate local worktrees, all at high effort. Each reported success. The integrating GPT-6.3 Astra worker implemented the learning settings, journal, site and command policy, invalidation and retry checks, integrated the changes locally and reran the checks above.

| Helper scope | Model | Helper commits | Local integration |
| --- | --- | --- | --- |
| Hermes source and documentation review | GPT-6.1 Terra | `0eb5fe6` | `cdf25a6` |
| Form workflows and labels | GPT-6.2 Sol | `c8b4399` | `3151a0d` |
| Document backup and restore | GPT-6.2 Sol | `028c556` | `d31bab8` |
| Onboarding | GPT-6.2 Sol | `173169b` | `67b80e5` |
| Tab context and discard | GPT-6.3 Astra | `753f5fd` | `ad54aa6` |
| Capture and interruption recovery | GPT-6.3 Astra | `92ff1ea`, `6f1b6dd` | `c123586`, `9d0bbc2` |
