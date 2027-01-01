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
4. Set a transcription model under **Voice** to talk to OpenTabs. On a secure (https) page, opening the assistant starts a conversation: pause to send, hear the reply, and it listens again. If the assistant asks something, answer by voice. Approvals always need a click. **Stop** ends the conversation, **Type** (or just typing) switches to chat, and the microphone icon switches back. Tap the bubble to interrupt a reply.

Chat uses `/chat/completions`. Speech presets configure each direction independently. **Read aloud** offers the voices of this device (free, no key), ElevenLabs, Gemini, Grok, Groq, Mistral, MiniMax, OpenAI and any server with an OpenAI-compatible `/audio/speech`, including local engines on localhost. Choose the voice, speed and when replies are spoken, and try it with **Hear it**. OpenAI [retires its current speech models](https://developers.openai.com/api/docs/deprecations) on 6 January 2027. Transcription uses `/audio/transcriptions`. [Groq Whisper](https://console.groq.com/docs/speech-to-text) and [Orpheus](https://console.groq.com/docs/text-to-speech) use the Groq endpoint; Orpheus generates WAV and accepts up to 200 characters. [Google transcription](https://ai.google.dev/gemini-api/docs/audio) and [speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) use Gemini Interactions with `store: false`. Switching to another service requires that service’s key. API keys are stored in this browser profile without additional encryption.

**New chat** and **History** are available in both the toolbar and assistant. The last 12 chats (up to 16 messages each) are held in browser session storage, excluding private tabs. The background saves requests before work starts, including interrupted turns. History lists conversations with the current provider, whichever model you use. Reopening restores messages only; sending another message shares the restored context with that provider. Delete individual chats in History. Restarting the browser clears this history. Each chat gets a title of three to five words. The chat model writes it in one short extra request after the first reply; if that fails, the title comes from your message.

Drag the character anywhere or throw it; it stays where it stops. Right-click it for New chat, History, Model, Settings and Hide. **Hide** removes it from the page until you use the shortcut or toolbar again. Hover the working card to read text that was shortened.

**Load models** shows Vision, STT and TTS for each model: ✓ supported, × not supported, ? unknown. **Save providers** keeps the selected chat model’s reported capabilities for the assistant. Reopen the panel to see them under the model ID. The separate speech settings show which models are actually configured for dictation and playback.

After reloading a temporary extension, refresh any already-open fixture tabs to reconnect their content scripts. If the demo is interrupted, check the fields before retrying. Documents are unavailable in private tabs.

## Browser tasks and memory

Open the [setup guide](docs/onboarding.md) from the toolbar or Settings to try a safe sample, skip steps or resume setup. The [workflow review](docs/workflow-review.md) links to the local fixtures and limitations.

Choose **Enable across sites & open** once in the popup to request HTTP(S) and tab access together. A lightweight shortcut listener runs on regular pages; hold **right Ctrl** for half a second to open the assistant. Change this under **Settings → Assistant**: record a combination such as Alt + J, or tap one modifier to use it as a hold key. **Open assistant** still works on the current page without the broad grant. **Individual permissions** provides per-site shortcuts and separate tab controls. Firefox may require its own data consent. **Enter** sends, **Shift+Enter** inserts a line break.

**Page on** is the default. It shares filtered page text, field labels and selected link destinations with the configured provider. With tab permission, it includes titles and sites of up to nine other recently used, loaded tabs in the current window. [Tab search and reviewed unloading](docs/tabs.md) work within the same ten-tab limit per request. Switch to **Page off** before sending to exclude page and tab tools; this preference is remembered. Use a model supporting function calls via Chat Completions.

See [screenshot controls and recovery](docs/screen.md) for the preview, masking limits and a sample PNG. For a flight search, try “Find flights from Mumbai to Kolkata on 1 January.” A pointer marks the target before each edit or click. With a supported vision model, the assistant can request a screenshot of the active page. Inspect the masked preview, then choose **Share for this task** (for games and maps that need a look after each move) or **Share once**.

**Settings → Providers** offers OpenAI, Groq, Gemini, OpenRouter, FreeInference, Ollama and a custom OpenAI-compatible endpoint. Changing URLs clears the key field. Use **Load models** and **Save providers** to import reported limits or enter a context window manually. The chat meter uses the latest call’s provider token count, including its reply. If usage is missing, an estimate is labeled. Remaining tokens are shown only when the context window is known.

**Settings → Assistant → Page detail** sets how much of the page goes to the model at each step: Light, Balanced or Full. It drops by itself when the context window is small or nearly full. [What is sent and how it is shortened](docs/agent.md#context-size).

**Settings → Memories → Learn preferences from chat** is on by default. Every four completed turns by default, local rules look for preferences such as concise replies, units and travel choices, and save a private note. No extra model call is made, and a note is unused until you turn on **Use in chats** for it. Private tabs and page content are excluded.

Set a **Reply personality**, change review frequency, pause learning, limit sites or search your **Local journal** under Memories. Right-click the OpenTabs toolbar icon and choose **Learning controls and commands** to inspect or change these settings without opening chat. Use `block` for the displayed site or `block example.org` for a specified site. [How learning and deletion work](docs/learning.md).

**Import from ChatGPT** and **Import from Claude**, also under Memories, open that site in a new tab and send one visible prompt asking for browser-related preferences. OpenTabs reads only the marked answer in that tab, removes contact details and instructions, and shows the list for editing before saving. You need to be signed in there. It waits up to ten minutes and **Cancel** stops it. For any other assistant, choose **Copy prompt**, send it there and paste the answer.

**Settings → Skills** holds your custom instructions and skills. A skill is a short Markdown file (`SKILL.md`) with a name, a description, matching sites and instructions. It joins a request when you are on its site or ask for what it does. Two examples are included. You can write, import, export, switch off and delete them. Instructions and matching skills go to your chat provider. They cannot approve actions.

After cross-site setup, the toolbar icon opens the assistant directly on supported pages. **Settings → General** contains access controls, a one-time or repeating local reminder and optional unfinished-chat nudges. Reminders show an icon badge and a message in the assistant. They don't run browser tasks.

With **Page on**, OpenTabs works through the request on its own: it opens sites, searches, follows links, types, picks options and presses keys, across page loads and new tabs. It asks before paying, ordering, sending, posting, deleting, accepting terms, submitting other forms, attaching files, or sharing personal details you did not type in the chat. Sign-in, CAPTCHA and payment details stay with you. **Stop** cancels remaining steps and keeps completed edits. A task can take up to 120 steps or ten minutes; send “continue” to go on. See [what runs without asking](docs/agent.md#what-runs-without-asking).

Send `/remember I prefer morning flights` or `Remember that I prefer morning flights` to save locally without calling a model. **Settings → Memories** lets you edit, delete, export and opt individual notes into keyword-based retrieval for the configured chat provider. Private tabs cannot save or retrieve memories.

## Files and application forms

Choose **Add files / Documents** in the assistant or open **Settings → Documents**. Use [Library backup and recovery](docs/documents.md#backup-and-recovery) for an unencrypted local export or to restore into a fresh profile. Drop files into the extension page or choose **Add files**. Review each file before saving. Supported formats: PDF, PNG, JPEG, WebP, UTF-8 TXT and Markdown, up to 20 MiB each.

- **A copy** keeps the bytes in this browser profile. Enable text extraction to make a résumé searchable.
- **Extracted text only** saves searchable passages without an attachable original. Review the preview first. Text extraction supports up to 100 PDF pages and 200,000 characters. Images and scanned documents have no OCR.
- **A reference** stores identifying metadata and a fingerprint. On supporting browsers, **Add files** can save a file handle. A location note is only a reminder: if access expires or the file was dropped, reselect the original. Changed files must be imported again.

**Share relevant text** lets the configured chat provider receive up to three matching passages with source names per query. Leave it off to keep the document out of chat. To use it, mention specific terms, e.g. “Use the university and graduation details in my résumé; ask me about anything missing.”

Ask “Attach my saved résumé” with browser tools enabled. Choose a saved copy in chat, check the site and field, then choose **Attach once**. Text sharing is not required. For references or to choose a field manually, open **Add files / Documents** from the destination page. Select an empty, visible, labeled file field and a saved file. This request expires after five minutes. The site can upload the file on selection, before a form is submitted. OpenTabs never submits the form. Try the local fixture with test files first. [Storage details and limitations](docs/documents.md).

## Floating assistant test

Load the extension, run `npm run fixture`, and open `http://127.0.0.1:4173/opentabs-fixture.html`. Click the character and choose **Fill demo form**. The virtual cursor moves to each field before the edit; green outlines appear after verification. Reduced motion uses static outlines. The demo needs no provider and has no submit action.

After the first field fills, click **Stop** or **Leave the demo page**. The second page has matching fields that should stay blank. To automate this check with a separate Playwright installation, set `NODE_PATH` to its `node_modules`, `CHROMIUM_BIN` to full Chromium, and run `node tests/demo.chromium.mjs` after `npm run build` with the fixture server running. `node tests/assistant.chromium.mjs` checks the voice conversation, chat, the right-click menu, dragging, a custom shortcut and the preference import, and needs no server.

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
