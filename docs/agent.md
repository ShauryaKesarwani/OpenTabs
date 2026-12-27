# Browser tasks

`src/agent/loop.ts` defines the system prompt, provider contract and decision limit. `src/providers/agent.ts` sends one Chat Completions turn at a time. `src/agent/tools.ts` derives the provider's function definitions from the same Zod schemas used to parse responses. Zod JIT is disabled for MV3. The controller checks the sender, scope, provider and turn token; the browser executor validates one-time decisions immediately before acting.

Chat history is held in `storage.session` (12 conversations, 16 messages each, no private tabs). History is scoped to the provider URL and model. The model can publish a checklist, ask questions, read text, scroll, wait, look up tabs, request navigation and propose edits, native dropdown selections or limited button clicks. These tools work across sites. Clicks and edits require review. File uploads use the separate user-controlled document library.

## Limits and recovery

- Each observation includes up to 3,000 characters of visible text, 40 eligible controls, 10 upload labels and 12 filtered links. Field values are excluded. Filtering is heuristic; pages can still display sensitive text. An empty initial observation gets one delayed retry. The snapshot is DOM-derived, without screenshots or frame traversal.
- `read` supports `viewport`, `interactive`, `forms`, `text`, `full` and `article`. The last two walk rendered text beyond the viewport, capped at 15,000 visited nodes and 200,000 characters before paging. Use `nextOffset` for additional text. [Mozilla Readability](https://github.com/mozilla/readability) processes a detached text-only document for article mode. [dom-accessibility-api](https://github.com/eps1lon/dom-accessibility-api) assists with roles and disabled options. Page HTML, scripts, styles and raw form values are not included.
- With permission, browser context includes at most 10 recently accessed, loaded tabs. `tabs` separately searches HTTP(S) titles and origins in the current window, most recently accessed first where supported. Results include `total` and `nextOffset` for paging in groups of 20. Private tabs are omitted. Discarded and browser-reported frozen tabs require `includeUnloaded`.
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
