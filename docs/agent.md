# Browser tasks

`src/agent/loop.ts` defines the system prompt, provider contract and decision limit. `src/providers/agent.ts` sends one Chat Completions turn at a time. `src/agent/tools.ts` derives the provider's function definitions from the same Zod schemas used to parse responses. Zod JIT is disabled for MV3. The controller checks the sender, scope, provider and turn token; the browser executor validates one-time decisions immediately before acting.

Chat history stays on the current page (up to 16 messages). The model can publish a checklist, ask a question with optional choices, read visible text, scroll, wait, list tabs, request a switch or navigation, and propose edits and limited button clicks. No generated scripts, arbitrary selectors, form submission, file uploads or credential tools. A page can attach side effects to ordinary controls, so clicks and edits require review. The executor reports dispatch separately from verification.

## Limits and recovery

- The current observation includes at most 3,000 characters of visible text, 40 eligible controls and 24 non-private HTTP(S) tabs in the current window with optional access. Field values are excluded. Filtering is heuristic; a page can still display sensitive text. The snapshot is DOM-derived, without screenshots or frame traversal.
- Reads rotate handles. Mutations, navigation and actions invalidate them. The controller refreshes context after page operations. A task has 12 tool calls, a four-minute deadline, a six-result model history and no automatic retry of side effects.
- `storage.session` checkpoints store task IDs, phase and completion counts. Worker loss during an in-page action ends the run, including pending approvals. Inspect the page and start again.
- Approved navigation or tab switching can leave a one-use handoff for up to two minutes within the original deadline. It keeps the latest goal, provider URL/model, destination URL, tab/window IDs, navigation call and previous tool names in session storage. These may include private text; a handoff never includes an API key, previous page contents, target handles or standing approvals. Open the assistant on the exact destination and choose Resume to inspect again. Re-check missing decisions: the model does not inherit the whole transcript. Redirects, private windows and unexpected navigation do not qualify.
- Explicit memories are local IndexedDB records. Provider sharing defaults off per record. A reviewed preference can be saved from chat; background browsing is not recorded.

## Evidence

Chromium 147 on Linux: controlled fixture and mock endpoint with test host/tab grants. Verified Stop, navigation interruption, forced worker termination, stale edits, keyboard interaction, question, todo, approval/decline, verified typing, reading, waiting, new tab navigation and switching. Live model quality and native Firefox permission dialogs are unverified.

References: [single-step function calls](https://developers.openai.com/api/docs/guides/function-calling), [Firefox data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/), [storage.session](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session), [dynamic content scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts).

The [Jev experiment](https://github.com/browser-use/jev-ultrafast) uses indexed targets and a separate text generator. OpenTabs uses short observations and local validation with the selected provider. Before introducing routing or reasoning controls, compare completion rate, wrong targets, latency and model calls on the same fixtures. A second provider would need its own sharing consent.

## Local benchmark

After `npm run build`, make Playwright available via `NODE_PATH` and set `CHROMIUM_BIN` to full Chromium. Run `node scripts/benchmark.mjs 3` to repeat read, approved edit/preview, decline and cross-page resume scenarios three times. Each uses a fresh page, deterministic local Chat Completions responses and automated decisions. The script reports task time from Enter to final response, asserts the action sequence and counts provider calls. The resume case includes page loading and the 500 ms shortcut hold, and checks that the destination is not shared before Resume. It measures the harness, not live reasoning accuracy, user decision time or internet latency.
