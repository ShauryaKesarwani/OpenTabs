# Visible tab screenshots and recovery

In **Send with page**, try “Take a PNG screenshot of this tab.” A literal request starts local preview before any model call. An indirect request such as “Check the layout” lets the provider decide whether to request a screenshot. Chat only, private tabs and models known to reject image input cannot capture. Models with unknown support can try image input. A refusal disables screenshots for the rest of the task.

OpenTabs requests its optional `<all_urls>` screen grant separately from tab lookup. The browser may also need a toolbar gesture. Use the OpenTabs toolbar button or Alt+Shift+O in the active tab and retry. The [Firefox API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabs/captureVisibleTab) and [Chromium API](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-captureVisibleTab) capture the selected tab in a window. OpenTabs never switches tabs for a picture or captures the desktop.

Review the source, provider and model before sharing. The worker checks the active document, URL and grants around capture and before sending. A switch, navigation, provider change or permission removal invalidates the pending preview. The PNG is bounded to 1280 × 1000 and 1,000,000 bytes, shrinking further when necessary. Masks cover detected fields including open shadow roots, marked private regions, videos, inaccessible frames and the assistant. Ordinary text, canvas, closed roots and moving or transformed content can still expose information. Decline if unsure. Images stay out of checkpoints, handoffs and chat history.

**Share once** sends the exact reviewed bytes once. Corrections and HTTP retries cannot reuse the image. **Share for this task** permits later pictures on the same origin and visual actions described in the prompt. A worker restart loses approvals. Only initial planning can reconnect from the original document within one minute. If a write loses its reply, the worker checks for arrival after navigation or stops for manual review. Inspect fields and file selections before starting again.

## Local verification

Use the [browser test setup](resume-workflow.md#reproduce) and disposable profiles. Both fixtures bind loopback on ephemeral ports. The optional Chromium output argument regenerates the [synthetic sample](screen-sample.png) from [the fixture](../tests/fixtures/screen.html).

```sh
node tests/screen.chromium.mjs docs/screen-sample.png
node tests/resume.chromium.mjs
FIREFOX_BIN=/path/to/firefox node tests/suspension.firefox.mjs
FIREFOX_BIN=/path/to/firefox node tests/suspension.firefox.mjs --toolbar
```

Chromium checks the real permission page’s **Not now**, a pregranted disposable extension, PNG header and dimensions, pixel masks, equality with the approved preview, one send across a later read and no retry on HTTP 503. It simulates a revoked permission result, drops an edit acknowledgement and terminates the worker between file selection and acknowledgement. No form submits. Native optional permission dialogs and operating-system crashes remain manual checks.

Firefox 148.0.2 reported a missing activeTab permission in a temporary MV3 install despite the manifest host grant. The headless test checks for a safe denial or a valid masked capture. The headed `--toolbar` test requires a real PNG. Press Alt+Shift+O when the fixture asks. This copy omits the popup to isolate the browser action grant. Both runs wait 45 seconds for idle suspension and reject stale approvals after the background restarts.
