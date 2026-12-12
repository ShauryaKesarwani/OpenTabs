# OpenTabs

OpenTabs is a local-first browser assistant project. This scaffold uses WXT, React, and strict TypeScript. Open its toolbar popup to launch the assistant, open settings, or check the background connection.

## Develop in Zen or Firefox

Install Node.js 22.12 or later, then run `npm ci`.

For Zen on Windows, create an ignored `web-ext.config.ts` in the project root with the following contents. Adjust the path if Zen is installed elsewhere. For a standard Firefox installation, WXT can usually find the browser automatically.

```ts
import { defineWebExtConfig } from 'wxt';

export default defineWebExtConfig({
  binaries: {
    firefox: 'C:/Program Files/Zen Browser/zen.exe',
  },
});
```

Run `npm run dev:firefox` to start WXT with hot reload and load the extension in a temporary browser profile.

To test in your usual Zen or Firefox profile, run `npm run build:firefox`. Open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on**, and choose `.output/firefox-mv3/manifest.json`. After rebuilding, use **Reload** on the extension's card. [Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

## Chromium and checks

- `npm run dev` starts the Chrome development build.
- `npm run build` builds to `.output/chrome-mv3`. In Chrome (`chrome://extensions`) or Edge (`edge://extensions`), enable **Developer mode** and use **Load unpacked** with that directory.
- `npm test` checks the chat and microphone message validators.
- `npm run typecheck` checks TypeScript. `npm run lint:firefox` validates the Firefox build after `npm run build:firefox`.

## Open the assistant in Zen or Firefox

1. Build and reload the temporary add-on using the steps above.
2. On a regular web tab, press **Alt+Shift+O** or click the OpenTabs toolbar icon. Select **Open assistant** to open the floating chat on the active tab. To change a conflicting shortcut, use **Manage Extension Shortcuts** in the Add-ons Manager.
3. Open **Settings** from the toolbar popup. Save an OpenAI-compatible API base URL such as `https://api.openai.com/v1`, a model ID, and an API key if your server requires one. Allow access to the configured host when prompted. Close and reopen the chat after changing settings.
4. To dictate, configure a transcription model supported by that same provider, such as `whisper-1` on OpenAI. On a secure page, choose **Mic**, grant microphone access, and stop recording. **Transcribe** confirms the destination and adds the result to your draft for review.

Chat sends typed conversation text to the configured `/chat/completions` endpoint. Dictation uses `/audio/transcriptions` and sends a clip only after confirmation. The API key is stored in the browser profile without additional encryption. Page access is granted for the active tab when the toolbar popup opens. Protected browser pages cannot host the overlay. The development fixture still mounts the blob automatically.

## Floating assistant test

Run `npm run build:firefox` and load `.output/firefox-mv3/manifest.json` as a temporary add-on in Zen or Firefox. Run `npm run fixture` in a separate terminal and open `http://127.0.0.1:4173/opentabs-fixture.html`. Refresh the page if it was already open when you loaded the extension. Click the blue character in the bottom-right corner to toggle the panel. With the character focused, Escape also closes it. Firefox and Zen remove temporary add-ons when restarted, so load the manifest again after a restart.

## Scaffold decisions

Both targets use Manifest V3. The Firefox build uses a local add-on ID so temporary installs keep the same identity. Right-click the OpenTabs toolbar icon and choose **OpenTabs Settings** to change the floating character's visibility on the test page. This uses the context menu and local storage permissions. The development runner, `web-ext`, is pinned to 10.8.0 because 10.9.0 introduced a dependency flagged by npm audit. See the [project brief](PROJECT_BRIEF.md) for later milestones and [WXT's browser startup guide](https://wxt.dev/guide/essentials/config/browser-startup) for browser configuration.

The initial scaffold was checked with Node.js 25.6.1, WXT 0.21.5, and a temporary add-on install in headless Zen 1.25.1b. Type checking and both builds passed. Firefox lint reported two warnings in bundled React DOM code and zero errors. Chromium runtime testing is pending.

## Chat implementation

This slice uses a direct background adapter to exercise the provider contract and keep credentials away from the overlay. The Vercel AI SDK comparison remains on the [TODO list](TODO.md). Chat and microphone controls are separate React components inside the existing WXT Shadow DOM overlay. Tailwind v4 is used for their layout and for provider settings.

- [WXT content script UI](https://wxt.dev/guide/essentials/content-scripts.html)
- [WebExtensions activeTab permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission)
- [OpenAI chat completions](https://developers.openai.com/api/reference/chat-completions/overview/)
- [OpenAI audio transcription](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create)

Zen 1.26b verified the shortcut, on-demand overlay, saved settings, text reply and microphone-to-draft flow in a temporary profile with a localhost mock API and synthetic microphone input. A live provider, physical microphone and Chromium runtime are pending.
