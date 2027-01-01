# Building and testing

Install Node.js 22.13 or later, then run `npm ci`. The complete unit suite needs Node 26 because one speech test uses a newer Base64 method.

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Chrome, Edge and Chromium build in `.output/chrome-mv3` |
| `npm run build:firefox` | Firefox and Zen build in `.output/firefox-mv3` |
| `npm run dev` | Chrome development build with reload |
| `npm run dev:firefox` | Firefox development build for your current profile |
| `npm run dev:firefox:temp` | Opens Zen or Firefox with a fresh test profile |
| `npm run fixture` | Serves the local practice page |
| `npm run typecheck` | Checks TypeScript |
| `npm test` | Unit tests. Set `CHROMIUM_BIN` to Chromium's `headless_shell` to include the page fixture |
| `npm run lint:firefox` | Validates the Firefox build |
| `npm run benchmark` | Runs the local task benchmark |

The [workflow review](workflow-review.md#review-and-reproduce) lists the browser suites and their setup.

## Develop in Zen or Firefox

**Current profile.** Run `npm run dev:firefox`. Go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv3-dev/manifest.json`. Keep the dev server running for hot reload. If you restart it, click **Reload** on the add-on card. [Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)

**Fresh test profile.** Run `npm run dev:firefox:temp`. On Linux and Windows, OpenTabs looks for Zen first and falls back to Firefox. Set `OPENTABS_FIREFOX_BINARY` to use a specific browser:

```sh
OPENTABS_FIREFOX_BINARY=/path/to/firefox npm run dev:firefox:temp
```

```powershell
$env:OPENTABS_FIREFOX_BINARY = 'C:\Program Files\Mozilla Firefox\firefox.exe'
npm run dev:firefox:temp
```

For a Flatpak install, use the `flatpak:<app-id>` value supported by `web-ext`. After reloading a temporary extension, refresh any open pages to reconnect them.

## Practice page

Load the extension, run `npm run fixture`, and open `http://127.0.0.1:4173/opentabs-fixture.html`. Click the character and choose **Fill demo form**. It needs no provider and has no submit action. After the first field fills, click **Stop** or **Leave the demo page**. The second page has matching fields that should stay blank.

`node tests/demo.chromium.mjs` automates this while the fixture server runs. `node tests/assistant.chromium.mjs` checks voice, chat, the menu, dragging, a custom shortcut and the preference import, and needs no server. Both need Playwright on `NODE_PATH` and a build.

## README recordings

[`scripts/record-demos.mjs`](../scripts/record-demos.mjs) records a real Chromium window into `docs/media`. It needs Linux, Xvfb, `ffmpeg`, Python 3, `libXtst` and Playwright:

```sh
npm run build
export NODE_PATH=/path/to/node_modules
xvfb-run -a -s '-screen 0 1280x800x24' node scripts/record-demos.mjs form
xvfb-run -a -s '-screen 0 1280x800x24' node scripts/record-demos.mjs youtube
xvfb-run -a -s '-screen 0 1280x800x24' node scripts/record-demos.mjs screenshots
```

`form` uses the [Fieldwork page](../tests/fixtures/fieldwork/README.md) and its fictional résumé. To use your own, add `--resume file.pdf --answers values.json`. The JSON holds the `University`, `Major` and `Skills` to type, and each must appear in the résumé text OpenTabs shares. Keep both files outside the repo. Stop `npm run fixture` first or pass `--port`.

The model and speech service are scripted stand-ins, and site access is granted in a temporary copy of the extension. The browser, pages, approvals and edits are real. YouTube asks some servers for a human check. In that case the recording stops as the video opens; use a home connection to include playback.

## Technical notes

- Both targets use Manifest V3. The Firefox build uses a local add-on ID so temporary installs keep the same identity.
- `web-ext` is pinned to 10.8.0 because 10.9.0 introduced a dependency flagged by npm audit.
- A direct background adapter calls `/chat/completions` and keeps credentials away from the page overlay. The Vercel AI SDK comparison remains on the [TODO list](../TODO.md).
- The overlay uses React and Tailwind v4 in a WXT Shadow DOM.

References: [WXT content script UI](https://wxt.dev/guide/essentials/content-scripts.html) · [WXT browser startup](https://wxt.dev/guide/essentials/config/browser-startup) · [activeTab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission) · [OpenAI chat completions](https://developers.openai.com/api/reference/chat-completions/overview/) · [transcription](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create) · [speech](https://developers.openai.com/api/reference/resources/audio/subresources/speech/methods/create) · [model listing](https://developers.openai.com/api/reference/resources/models/methods/list) · [OpenRouter input modalities](https://openrouter.ai/docs/api/api-reference/models/get-models)

To publish a version, see [releasing](releasing.md).
