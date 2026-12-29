# OpenTabs

OpenTabs is a local-first browser assistant project. This scaffold uses WXT, React, and strict TypeScript. Open its toolbar popup to launch the assistant, open settings, or check the background connection.

## Develop in Zen or Firefox

Install Node.js 22.13 or a current Node 24 LTS release, then run `npm ci`.

**Current profile.** Run `npm run dev:firefox`. In your open Zen or Firefox window, go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv3-dev/manifest.json`. Keep the dev server running for hot reload. If you restart the dev server, click **Reload** on the add-on card to reconnect it. [Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

**Fresh test profile.** Run `npm run dev:firefox:temp`. WXT launches the browser, installs OpenTabs temporarily, and reloads it as you edit. On Linux and Windows, OpenTabs looks for Zen first and falls back to Firefox.

To select a specific browser or use a custom install, set `OPENTABS_FIREFOX_BINARY` before running the fresh-profile command. On Linux, use `OPENTABS_FIREFOX_BINARY=/path/to/firefox npm run dev:firefox:temp`. In PowerShell, run `$env:OPENTABS_FIREFOX_BINARY = 'C:\Program Files\Mozilla Firefox\firefox.exe'` and then `npm run dev:firefox:temp`. For a Flatpak install, use the `flatpak:<app-id>` value supported by `web-ext`.

## Chromium and checks

- `npm run dev` starts the Chrome development build.
- `npm run build` builds to `.output/chrome-mv3`. In Chrome (`chrome://extensions`) or Edge (`edge://extensions`), enable **Developer mode** and use **Load unpacked** with that directory.
- `npm test` covers the agent limits, tool inputs, memory, speech, shortcuts and demo protocol. Set `CHROMIUM_BIN` to Chromium's `headless_shell` to include the DOM fixture.
- `npm run typecheck` checks TypeScript. `npm run lint:firefox` validates the Firefox build after `npm run build:firefox`.

## Open the assistant in Zen or Firefox

1. Build and reload the temporary add-on using the steps above.
2. On a regular web tab, press **Alt+Shift+O** or click the OpenTabs toolbar icon. Select **Open assistant** to open the floating chat on the active tab. To change a conflicting shortcut, use **Manage Extension Shortcuts** in the Add-ons Manager.
3. Open **Settings** from the toolbar popup. Enter an OpenAI-compatible API base URL such as `https://api.openai.com/v1` and an API key if required. **Load models** lists the IDs returned by that endpoint; choosing one fills the editable model ID. **Check connection** tests `/models` without running inference. The chat model's **Vision (image input)** label uses provider metadata or OpenAI's documentation for known IDs on its official endpoint. If neither source confirms support, it shows **Unknown**. If a provider doesn't list models, you can still enter an ID manually. Allow host access when prompted, save, and close and reopen the assistant.
4. Set a speech model ID to use voice. On a secure page, choose **Mic** and grant microphone access. Tap the orb to transcribe and send in the displayed mode, the keyboard to review before transcription, or the square to discard. If a draft exists, dictation adds to it for review. **Generate speech** sends the latest reply to the configured TTS provider and gives you an audio player.

Chat uses `/chat/completions`. Speech presets configure each direction independently. OpenAI-compatible speech uses `/audio/transcriptions` and `/audio/speech` (MP3, `alloy` by default). [Groq Whisper](https://console.groq.com/docs/speech-to-text) and [Orpheus](https://console.groq.com/docs/text-to-speech) use the Groq endpoint; Orpheus generates WAV and accepts up to 200 characters. [Google transcription](https://ai.google.dev/gemini-api/docs/audio) and [speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) use Gemini Interactions with `store: false`. Switching to another service requires that service’s key. API keys are stored in this browser profile without additional encryption.

**New chat** and **History** are available in both the toolbar and assistant. The last 12 chats (up to 16 messages each) are held in browser session storage, excluding private tabs. The background saves requests before work starts, including interrupted turns. History lists conversations matching the current chat URL and model. Reopening restores messages only; sending another message shares the restored context with that provider. Delete individual chats in History. Restarting the browser clears this history.

**Load models** shows Vision, STT and TTS for each model: ✓ supported, × not supported, ? unknown. **Save providers** keeps the selected chat model’s reported capabilities for the assistant. Reopen the panel to see them under the model ID. The separate speech settings show which models are actually configured for dictation and playback.

After reloading a temporary extension, refresh any already-open fixture tabs to reconnect their content scripts. If the demo is interrupted, check the fields before retrying. Documents are unavailable in private tabs.

## Browser tasks and memory

Choose **Enable across sites & open** once in the popup to request HTTP(S) and tab access together. A lightweight shortcut listener runs on regular pages; hold **right Ctrl** for half a second to open the assistant. **Open assistant** still works on the current page without the broad grant. **Individual permissions** provides per-site shortcuts and separate tab controls. Firefox may require its own data consent. **Enter** sends, **Shift+Enter** inserts a line break.

**Send with page** is the default. It shares filtered page text, field labels and selected link destinations with the configured provider. With tab permission, it includes titles and sites of up to ten recent loaded tabs in the current window. Tab search can retrieve more on demand. Choose **Chat only** before sending to exclude page and tab tools; this preference is remembered. Use a model supporting single function calls via Chat Completions.

For a flight search, try “Find flights from Mumbai to Kolkata on 1 January.” OpenTabs can fill matching route controls, wait for city suggestions and select the departure day. A blue pointer marks the target before each edit or click. With a supported vision model, the assistant can request a screenshot of the active page. Inspect the masked preview before choosing **Share once**.

**Settings → Providers** offers OpenAI, Groq, Gemini, OpenRouter, FreeInference, Ollama and a custom OpenAI-compatible endpoint. Changing URLs clears the key field. Use **Load models** and **Save providers** to import reported limits or enter a context window manually. The chat meter uses the latest call’s provider token count, including its reply. If usage is missing, an estimate is labeled. Remaining tokens are shown only when the context window is known.

**Settings → Memories → Learn preferences from chat** enables local, rule-based checks after each four completed turns of a conversation. Recognized preferences include concise replies, bullets, units and travel choices. An explicit preference or repeated signal produces a private note. No extra model call is made. Review, edit, delete or enable sharing per note. Private tabs and page content are excluded.

After cross-site setup, the toolbar icon opens the assistant directly on supported pages. **Settings → General** contains access controls, a one-time or repeating local reminder and optional unfinished-chat nudges. Reminders show an icon badge and a message in the assistant. They don't run browser tasks.

With **Send with page**, OpenTabs can type a matching request into an empty search field, run eligible searches, open requested homepages and use limited browsing controls automatically. Other edits and tab switches require review. **Stop** cancels remaining steps and keeps completed edits. **Allow & continue** authorizes a fresh read of the reviewed destination. **Allow & pause** waits for **Resume**. Search redirects that change only recognized tracking parameters can continue automatically. Other redirects require review. Handoffs expire in two minutes. See [agent scope and diagnostics](docs/agent.md).

Send `/remember I prefer morning flights` or `Remember that I prefer morning flights` to save locally without calling a model. **Settings → Memories** lets you edit, delete, export and opt individual notes into keyword-based retrieval for the configured chat provider. Private tabs cannot save or retrieve memories.

## Files and application forms

Choose **Add files / Documents** in the assistant or open **Settings → Document library**. Drop files into the extension page or choose **Add files**. Review each file before saving. Supported formats: PDF, PNG, JPEG, WebP, UTF-8 TXT and Markdown, up to 20 MiB each.

- **A copy** keeps the bytes in this browser profile. Enable text extraction to make a résumé searchable.
- **Extracted text only** saves searchable passages without an attachable original. Review the preview first. Text extraction supports up to 100 PDF pages and 200,000 characters. Images and scanned documents have no OCR.
- **A reference** stores identifying metadata and a fingerprint. On supporting browsers, **Add files** can save a file handle. A location note is only a reminder: if access expires or the file was dropped, reselect the original. Changed files must be imported again.

**Share relevant text** lets the configured chat provider receive up to three matching passages with source names per query. Leave it off to keep the document out of chat. To use it, mention specific terms, e.g. “Use the university and graduation details in my résumé; ask me about anything missing.”

Ask “Attach my saved résumé” with browser tools enabled. Choose a saved copy in chat, check the site and field, then choose **Attach once**. Text sharing is not required. For references or to choose a field manually, open **Add files / Documents** from the destination page. Select an empty, visible, labeled file field and a saved file. This request expires after five minutes. The site can upload the file on selection, before a form is submitted. OpenTabs never submits the form. Try the local fixture with test files first. [Storage details and limitations](docs/documents.md).

## Floating assistant test

Load the extension, run `npm run fixture`, and open `http://127.0.0.1:4173/opentabs-fixture.html`. Click the blue character and choose **Fill demo form**. The virtual cursor moves to each field before the edit; green outlines appear after verification. Reduced motion uses static outlines. The demo needs no provider and has no submit action.

After the first field fills, click **Stop** or **Leave the demo page**. The second page has matching fields that should stay blank. To automate this check with a separate Playwright installation, set `NODE_PATH` to its `node_modules`, `CHROMIUM_BIN` to full Chromium, and run `node tests/demo.chromium.mjs` after `npm run build` with the fixture server running.

## Scaffold decisions

Both targets use Manifest V3. The Firefox build uses a local add-on ID so temporary installs keep the same identity. Right-click the OpenTabs toolbar icon and choose **OpenTabs Settings** to change the floating character's visibility on the test page. This uses the context menu and local storage permissions. The development runner, `web-ext`, is pinned to 10.8.0 because 10.9.0 introduced a dependency flagged by npm audit. See the [project brief](PROJECT_BRIEF.md) for later milestones and [WXT's browser startup guide](https://wxt.dev/guide/essentials/config/browser-startup) for browser configuration.

The initial scaffold was checked with Node.js 25.6.1, WXT 0.21.5, and a temporary add-on install in headless Zen 1.25.1b. The demo fixture, popup, and background check were later verified in headless Chromium 147.

## Chat implementation

This slice uses a direct background adapter to exercise the provider contract and keep credentials away from the overlay. The Vercel AI SDK comparison remains on the [TODO list](TODO.md). Chat and microphone controls are separate React components inside the existing WXT Shadow DOM overlay. Tailwind v4 is used for their layout and for provider settings.

- [WXT content script UI](https://wxt.dev/guide/essentials/content-scripts.html)
- [WebExtensions activeTab permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission)
- [OpenAI chat completions](https://developers.openai.com/api/reference/chat-completions/overview/)
- [OpenAI audio transcription](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create)
- [OpenAI model listing](https://developers.openai.com/api/reference/resources/models/methods/list) and [speech generation](https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create)
- [OpenRouter model input modalities](https://openrouter.ai/docs/api/api-reference/models/get-models)

Zen 1.26b verified the shortcut, on-demand overlay, saved settings, text reply and microphone-to-draft flow in a temporary profile with a localhost mock API and synthetic microphone input. Headless Chromium 147 verified model discovery, the connection check, chat, shared-provider dictation and separate-provider speech generation against a localhost mock with host access pre-granted. Live providers and a physical microphone have yet to be verified.
