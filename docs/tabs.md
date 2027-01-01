# Tabs

The task page has its own observation and always occupies one of ten slots. With the optional `tabs` grant and page sharing enabled, the first browser request adds up to nine **other** HTTP(S) tabs in that window. The task tab ID is excluded even if the user has switched away, it appears twice in the query, or its status, title or access time is missing. The live observation remains the source for that slot. If the task page cannot be observed, the worker stops instead of filling its slot with another tab. Only IDs, origins, short titles and state flags are shared. Private tabs, URLs with credentials, invalid IDs and browser pages are skipped. Chat only and private tasks get no other tabs.

The `tabs` tool separately searches other titles and origins. Results include `total` and `nextOffset`. Only the latest page of nine is supplied to the next decision. Earlier results stay out of step history. Both paths require complete tabs without a pending navigation. Explicit search with `includeUnloaded` also finds discarded, unloaded or frozen tabs, marked `unloaded`. Chrome keeps frozen pages in memory but suspends their scripts.

[Chrome Tabs](https://developer.chrome.com/docs/extensions/reference/api/tabs#type-Tab) reports `lastAccessed` since Chrome 121 as the last activation in the window. [Firefox Tab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/Tab) documents an optional last access time. Both are epoch milliseconds. Finite positive timestamps sort newest first. Ties retain browser query order, as do missing, nonpositive or nonfinite times after known times. No activation history is recorded.

## Unload one tab

`discard_tab` accepts a title or site phrase from the user. If it matches several tabs, including protected ones, the worker asks for a more specific title or site and clears any pending batch. The answer cannot authorize the unload. A separate site grant is needed for a local safety check. The worker asks for one approval showing the origin, title and tab ID. It checks the match, grants, tab state and document again after approval. A reload, new match or failed check invalidates the action.

Only simple static documents qualify. The tool skips current, active, selected, pinned, split, audible, loading, suspended and browser-protected tabs. Firefox also reports [camera, microphone and screen sharing](https://searchfox.org/firefox-main/source/browser/components/extensions/schemas/tabs.json), which block unloading. The page check skips media, forms, editable controls, canvases, scripts, frames and detectable shadow or custom UI. Field values are never read. Browser APIs cannot establish whether every site has unsaved state. Closed shadow trees and changes between the last check and the native call are limitations.

[Chrome discard](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-discard) can choose a tab if no ID is supplied. OpenTabs always passes one ID. [Firefox discard](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/discard) can resolve without unloading. Both paths read back `discarded` and stop on an unconfirmed outcome. There is no close, reload or retry fallback.

[Script injection](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/executeScript) returned a document ID on Chromium 147 but omitted it on Firefox 148. The fallback uses a random marker in the [isolated per-frame global](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts), never in page markup or storage.

## Local verification

After both builds, run `CHROMIUM_BIN=/path/to/chromium node tests/tabs.browser.mjs` and `FIREFOX_BIN=/path/to/firefox node tests/tabs.browser.mjs firefox`. Disposable builds pre-grant access for loopback fixtures and a scripted provider. These checks do not exercise native permission prompts or Zen.

Chromium 147.0.7727.0 and Firefox 148.0.2 on Linux both passed the loopback check. The provider saw 9, 9 and 1 other tabs across the initial context and two lookup pages. Only the approved static article unloaded. A muted video and a draft stayed loaded. Both automation environments reported visible inactive documents, so the worker uses native tab selection flags. The Chromium run with Playwright attached could not confirm discard. The fixture launches Chromium directly and accepts `CHROMIUM_NO_SANDBOX=1` for isolated test containers that require it.
