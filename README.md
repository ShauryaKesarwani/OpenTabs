# OpenTabs

OpenTabs is a local-first browser assistant project. This scaffold uses WXT, React, and strict TypeScript. Open its toolbar popup to launch the assistant, open settings, or check the background connection.

## Develop in Zen or Firefox

Install Node.js 22.12 or later, then run `npm ci`.

**Current profile.** Run `npm run dev:firefox`. In your open Zen or Firefox window, go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv3-dev/manifest.json`. Keep the dev server running for hot reload. If you restart the dev server, click **Reload** on the add-on card to reconnect it. [Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

**Fresh test profile.** Run `npm run dev:firefox:temp`. WXT launches the browser, installs OpenTabs temporarily, and reloads it as you edit. On Linux and Windows, OpenTabs looks for Zen first and falls back to Firefox.

To select a specific browser or use a custom install, set `OPENTABS_FIREFOX_BINARY` before running the fresh-profile command. On Linux, use `OPENTABS_FIREFOX_BINARY=/path/to/firefox npm run dev:firefox:temp`. In PowerShell, run `$env:OPENTABS_FIREFOX_BINARY = 'C:\Program Files\Mozilla Firefox\firefox.exe'` and then `npm run dev:firefox:temp`. For a Flatpak install, use the `flatpak:<app-id>` value supported by `web-ext`.

## Chromium and checks

- `npm run dev` starts the Chrome development build.
- `npm run build` builds to `.output/chrome-mv3`. In Chrome (`chrome://extensions`) or Edge (`edge://extensions`), enable **Developer mode** and use **Load unpacked** with that directory.
- `npm test` checks the chat, speech and demo message validators.
- `npm run typecheck` checks TypeScript. `npm run lint:firefox` validates the Firefox build after `npm run build:firefox`.

## Open the assistant in Zen or Firefox

1. Build and reload the temporary add-on using the steps above.
2. On a regular web tab, press **Alt+Shift+O** or click the OpenTabs toolbar icon. Select **Open assistant** to open the floating chat on the active tab. To change a conflicting shortcut, use **Manage Extension Shortcuts** in the Add-ons Manager.
3. Open **Settings** from the toolbar popup. Enter an OpenAI-compatible API base URL such as `https://api.openai.com/v1` and an API key if required. **Load models** lists the IDs returned by that endpoint; choosing one fills the editable model ID. **Check connection** tests `/models` without running inference. The chat model's **Vision (image input)** label uses provider metadata or OpenAI's documentation for known IDs on its official endpoint. If neither source confirms support, it shows **Unknown**. If a provider doesn't list models, you can still enter an ID manually. Allow host access when prompted, save, and close and reopen the assistant.
4. For speech-to-text or text-to-speech, set an appropriate model ID. Each can reuse the chat URL and key or have its own provider. On a secure page, choose **Mic**, grant microphone access, and stop recording. **Transcribe** confirms the destination and adds the result to your draft for review. **Generate speech** sends the latest reply to the configured TTS provider and gives you an audio player.

Chat uses `/chat/completions`, dictation uses `/audio/transcriptions`, and TTS uses the compatible `/audio/speech` API with MP3 output and the `alloy` voice. A model list does not confirm support for any of those operations. API keys are stored in the browser profile without additional encryption. Page access is granted for the active tab when the toolbar popup opens. Protected browser pages cannot host the overlay. The development fixture still mounts the blob automatically.

## Floating assistant test

Load the extension in your target browser, then run `npm run fixture` and open the full URL printed in the terminal: `http://127.0.0.1:4173/opentabs-fixture.html`. Click the blue character in the bottom-right corner, then choose **Fill demo form**. OpenTabs inspects the two fields, fills them with example data, and verifies the values in the page. A blue virtual cursor visits the verified fields and marks them with green outlines. With reduced motion enabled, you see static outlines. The fixture has no submit action and needs no model or API key. With the character focused, Escape closes the panel. Firefox and Zen remove temporary add-ons when restarted, so load the manifest again after a restart.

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
