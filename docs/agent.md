# Browser tasks

`src/agent/loop.ts` defines the system prompt, provider contract and decision limit. `src/providers/agent.ts` sends one Chat Completions turn at a time. `src/agent/tools.ts` derives the provider's function definitions from the same Zod schemas used to parse responses. Zod JIT is disabled for MV3. The controller checks the sender, scope, provider and turn token; the browser executor validates one-time decisions immediately before acting.

Chat history is held in `storage.session` (12 conversations, 16 messages each, no private tabs). The background records the user turn before requesting a model decision and updates it on completion. History is scoped to the provider URL. Open-panel state and conversation pointers survive document changes within the session.

The background worker drives the task, so it survives page loads, redirects, route changes and new tabs. Each new document gets a panel that attaches to the running task. A model response can hold up to eight tool calls. They run in order, each rechecked against a fresh page, and the rest are dropped when the page changes. Nothing is specific to one site: knowledge about sites belongs in skills (`src/skills`). `call.ts` repairs common mistakes of smaller models, such as wrong tool or argument names, numbers as text and calls written as text. What cannot be repaired goes back to the model with the reason, up to three times per step. The virtual cursor shows each action before dispatch.

## What runs without asking

`src/agent/policy.ts` decides, and the executor recomputes the decision right before acting. Labels and URLs from pages are evidence, never permission.

| Automatic | Needs a decision |
| --- | --- |
| Reading, scrolling, searching, typing, selecting, ordinary clicks, and any key, combination or sequence sent to the page | Pay, buy, order, send, post, delete, confirm, accept, subscribe, sign up, download and similar labels, or any button with a price and a booking verb |
| Entering a booking flow (“Book tickets”) when the request asks to book | Any booking button on a page with a payment form |
| Submitting same-origin GET searches | Other form submissions, including Enter in chat or POST forms, and Enter or Space on a control whose click needs a decision |
| Links seen on the page, sites named in the request, search engines | Other URLs with a query, URLs or text with emails, long numbers, shared memories or whole preference phrases the user did not type in this chat |
| Clicks by position, judged by the label found there. A canvas or blank area counts once the screen is shared for the task | Clicks by position on a canvas or blank area without a shared screen, or on a risky label |
| Reading up to four seen links in background tabs | Other addresses with a query |
| Switching to a tab whose title or host matches the request | Other tab switches, unloading one tab, file attachments, screenshots (once or for the task) |

Suspected instructions in page text, and private tabs, disable automatic approval. This detection is a heuristic based on labels: a misleading or unusual label can be misjudged. Password, one-time code, card and sign-in controls are never listed. A CAPTCHA pauses the task; the user completes it and the task continues.

## Voice

`useRecorder.ts` records one turn and `speaker.ts` speaks the reply sentence by sentence. The microphone is closed while OpenTabs speaks. After a reply it listens for up to 25 seconds, and recordings without speech are never sent. On a page the task opened, it listens only if that site already has the microphone. Request formats for each service are in `src/providers/speech.ts` and covered by tests with mock replies; no live speech key has been used.

## Context size

Every request carries the system prompt, the tool list, the chat, earlier steps and one fresh page. `src/agent/compact.ts` keeps this small:

- **Page:** one line per control instead of JSON, with every page string quoted. The levels are Light (1,500 characters of text, 40 controls), Balanced (3,000 and 80, the default) and Full (8,000 and 160). A window of 16K tokens or less, or one that is 75% full, uses Light.
- **Steps:** the last three results in detail (up to 2,500 characters), the next nine as short outcomes, older ones as one line. Repeats collapse to a count.
- **Chat:** the newest message is whole. Older ones are shortened and share 12,000 characters.
- **Tools:** the list stays the same between steps, so providers that cache prompts can reuse it. IDs are checked in the page instead of being listed in each tool.

`read` fetches more on demand. `query` returns up to eight matching passages and 15 matching controls. The model chooses a level: `text` for words only, `controls` for what can be used, and `layout` to add positions, sizes and appearance. `offset` continues a long page. `read_pages` reads up to four links side by side.

First-request size in characters, measured live in December 2026: Wikipedia 17.5K → 12.5K, Hacker News 17.3K → 12.4K, Amazon.in 18.4K → 11.7K, GitHub 17.0K → 11.7K. About 7K of that is the prompt and tools. A `read` with `query` on the Wikipedia page made an 8K request.

## Preferences

Imported notes, and learned ones the user shares, are added to every request (up to 25). `src/memory/import.ts` runs the import: the background accepts a start only from Settings, ties the job to one tab and one random code, and rechecks the tab, frame and origin before giving out the prompt or accepting an answer. `src/memory/import-prompt.ts` parses the answer as untrusted text and drops contact details, long numbers, credentials, links and instruction-like lines. Nothing is saved before review.

## Diagnostics

Filter for `[OpenTabs]` in Firefox’s **about:debugging → This Firefox → OpenTabs → Inspect → Console** or Chromium’s **chrome://extensions → OpenTabs → service worker**. The page console reports panel messaging failures. Look for the task prefix, step, tool, provider status and timing, `page.stale`, `page.channel`, `page.route` and `handoff` events. Traces omit URLs, text, file names and credentials. Network payloads can contain private data.

## Limits and recovery

- Each observation lists text and controls up to the chosen page detail: on screen first, then the next screen, then up to 10 covered ones. It covers links, open shadow roots, checkboxes, rich-text editors and clickable containers. Values are shown only for search and route fields and for text this task entered; other fields show occupancy. Filtering is heuristic; pages can still display sensitive text. Same-origin frames and canvases are listed but not read. `screenshot` shows them and `click_at` acts on them by position (0–1000 across and down).
- In page mode, “Take a screenshot of this tab” opens a local masked PNG preview before the first model request. Visual tasks can also request a picture through the same tool. Review the destination and check for sensitive content. **Share once** authorizes one HTTP request, even on a provider error. **Share for this task** also allows fresh pictures after visual moves on that site. See [Screenshot permissions and recovery](screen.md) for limits and the synthetic sample.
- `provider.reject` distinguishes malformed JSON, missing choices, empty responses, invalid tool arguments and truncation. OpenTabs can request one corrected decision before executing anything for that step. Later calls in a batch stop at the first invalid one.
- `text` reads walk rendered text beyond the viewport and are paged. [dom-accessibility-api](https://github.com/eps1lon/dom-accessibility-api) assists with roles and disabled options. Page HTML, scripts, styles and raw form values are not included.
- [Tab context and unloading](tabs.md) count the observed page once and add up to nine other tabs with permission. The `tabs` tool searches other titles and origins in this window in pages of nine. Unloading requires one unique match and one-time approval.
- Control IDs belong to an element for the life of its document. Before approval and execution the page rechecks the element, role, risk, link and, for edits, that the user has not changed the value. Read and describe messages get up to three delivery attempts; writes are sent once. Failures go back to the model as evidence. A task ends after 120 steps, ten minutes, five failures in a row, or six attempts at one action (after three it is refused). It then asks the model for a summary, and “continue” resumes from the page.
- After each step the worker waits for DOM changes, short animations and visible loading indicators. Firefox can leave a message to a departed page unanswered, so `page-channel.ts` stops waiting once another document answers for the tab.
- `attach(label)` requests a local picker for one empty file field. Only the user can select a saved copy and authorize its release. The tool result reports attachment, not submission.
- `storage.session` checkpoints store task IDs, phase and completion counts. The browser can suspend the background worker. The same panel can reconnect once within a minute after worker loss during the initial read or decision. Worker loss during an in-page action ends the run, including pending approvals. Inspect the page and start again.
- **Allow & pause** leaves a one-use handoff for up to two minutes. It keeps the bounded chat transcript, goal, provider URL/model, destination, tab/window IDs and previous tool names in session storage. No provider key, observation or approval is transferred. Nothing is shared from the destination before **Resume**. Private tabs have no handoffs.
- `type` replaces a field’s text and follows focus when a field opens its own overlay input. It accepts a widget’s reformatted value, such as “Sat, Jan 2”. `submit: true` then presses Enter. `press` sends up to 20 keys in order, to one control or to the page. `+` holds keys together, as in `Shift+N` or `ArrowUp+Space` (`src/protocol/keys.ts`, US layout). A single key on a control reproduces the browser default if the page did not handle it. A sequence stops if the control changes. Shortcuts of the browser itself do not work. All input uses [synthetic events](https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted); a page that requires trusted events will ignore it. Neither `debugger` nor cookies access is requested.
- `media` reports the largest visible video: playing, paused, ended or loading, position, mute and fullscreen. Clicks and keys also report `playbackChanged`, and the rest of that batch is dropped so a second toggle cannot undo the first. Controls a player fades out stay listed. Players in frames of other sites or in shadow roots are not covered. Browsers may block sound until the user has clicked the page (`mayNeedUserClick`) and refuse scripted fullscreen without [user activation](https://developer.mozilla.org/en-US/docs/Web/Security/User_activation).
- A literal `search …` starts with a local search when the page has one search field, without a model call.
- Missing access to tabs, sites or the screen is requested when a step needs it, in a small extension window (a tab in Firefox). The user has one minute to answer. Declining continues the task without it, except that a direct screenshot request ends without a picture.
- The optional one-time web setup requests tab and HTTP(S) access via [permissions.request](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/permissions/request). A small dynamically registered shortcut loads the full overlay on demand. Browser-owned pages remain restricted.
- Explicit memories are local IndexedDB records. Provider sharing defaults off per record. Learning from chat is on by default and local. Background browsing is not recorded.

## Evidence

December 2026, Windows. All 17 benchmark scenarios pass in Chromium and, through a WebDriver BiDi copy of the script, in Zen 1.28b. Both use a mock provider with pre-granted access. Live with scripted decisions: Google Flights returned fares in Chromium; in headless Zen the form was completed but Google declined to return results. A weather search from the Google home page was typed and submitted without a model call and returned results; later runs met Google’s human check, where the task paused. DuckDuckGo search and links worked. `tests/assistant.chromium.mjs` covers the voice conversation, spoken answers, the menu, model change, titles, throwing, a custom shortcut and preference import with a fake microphone, a mock speech service and a stand-in ChatGPT page. The import has not been run with a signed-in ChatGPT or Claude account. BookMyShow city and movie selection worked, then the site blocked the test browser, so showtimes and seats are covered only by the fixture. Live model quality, a physical microphone and native Firefox permission dialogs are unverified.

References: [single-step function calls](https://developers.openai.com/api/docs/guides/function-calling), [Firefox data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/), [storage.session](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session), [dynamic content scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts).

The [Jev measurements](https://github.com/browser-use/jev-ultrafast/blob/main/docs/performance.md) report a 178 ms median decision and two separate calls for city names. Compare `provider.elapsedMs` (including reading the response) separately from page loads and browser execution.

January 2027, Windows: all 19 scenarios pass in Chromium. On a live YouTube video in Chromium with scripted decisions, K, Space, the play button and a click on the picture each toggled playback once without an approval, and M muted. F did not enter fullscreen. Playback in Zen is untested.

## Local benchmark

After `npm run build`, make Playwright available via `NODE_PATH` and set `CHROMIUM_BIN` to full Chromium. Run `node scripts/benchmark.mjs 3` to repeat every scenario three times. `TASK=flight` runs one scenario and `TRACE=1` prints worker diagnostics. Each scenario uses a fresh page and deterministic local Chat Completions responses, and reports task time from Enter to final reply, provider calls and request size.

Scenarios: page reading, batched edits, pause and resume, local search with reload and history, two pages read in parallel, malformed tool calls, a flight form with overlay fields and a calendar, a cinema booking that stops at payment, new-tab links, a human check, hostile page text, private text, a dead control, a 15-step task, a reviewed screenshot, a canvas game played by position, a video player with fading controls, a key on a risky control and a model that refuses pictures. This measures the harness, not live reasoning accuracy or internet latency.
