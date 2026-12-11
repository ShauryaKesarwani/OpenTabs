# OpenTabs

OpenTabs is a local-first browser assistant project. This scaffold uses WXT, React, and strict TypeScript. Open its toolbar popup to check that the extension loaded.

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
- `npm run typecheck` checks TypeScript. `npm run lint:firefox` validates the Firefox build after `npm run build:firefox`.

## Floating assistant test

Run `npm run build:firefox` and load `.output/firefox-mv3/manifest.json` as a temporary add-on in Zen or Firefox. Run `npm run fixture` in a separate terminal and open `http://127.0.0.1:4173/opentabs-fixture.html`. Refresh the page if it was already open when you loaded the extension. Click the blue character in the bottom-right corner to toggle the panel. With the character focused, Escape also closes it. Firefox and Zen remove temporary add-ons when restarted, so load the manifest again after a restart.

## Scaffold decisions

Both targets use Manifest V3. The Firefox build uses a local add-on ID so temporary installs keep the same identity. Right-click the OpenTabs toolbar icon and choose **OpenTabs Settings** to change the floating character's visibility on the test page. This uses the context menu and local storage permissions. The development runner, `web-ext`, is pinned to 10.8.0 because 10.9.0 introduced a dependency flagged by npm audit. See the [project brief](PROJECT_BRIEF.md) for later milestones and [WXT's browser startup guide](https://wxt.dev/guide/essentials/config/browser-startup) for browser configuration.

The initial scaffold was checked with Node.js 25.6.1, WXT 0.21.5, and a temporary add-on install in headless Zen 1.25.1b. Type checking and both builds passed. Firefox lint reported two warnings in bundled React DOM code and zero errors. Chromium runtime testing is pending.
