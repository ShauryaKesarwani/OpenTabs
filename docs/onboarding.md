# First-run setup

Open **Setup guide** from the OpenTabs toolbar popup or the Settings sidebar. The seven steps cover the chat provider, voice or chat and the shortcut, optional browser access, preference import, a practice task, learning and personality, and documents.

Use **Continue** after reviewing a step or **Skip for now** to move on. Choose any step to revisit it. OpenTabs keeps the selected step and each step’s reviewed or skipped status in local extension storage. Each guided settings link uses the same Settings tab and the ordinary settings controls. The guide never changes a permission or a learning choice on its own.

Provider settings explain which endpoints the browser may ask to access. **Review optional access** explains website, tab and Firefox data access next to the relevant controls. For the shortcut on a single site, open the toolbar popup while that site is active. The preference importer asks for access to the selected assistant’s site only when you choose its import button. Use the paste option to review a summary without granting site access.

**Fill sample form** runs a practice task in Settings with two fixed example values. It checks the resulting fields locally. The practice fields have no submission action and require no provider, credentials or host access. The development fixture exercises the animated browser executor separately. [Agent development and fixtures](agent.md)

## Checks

Use Node 26.15.1 for the full suite and follow the repository’s existing Playwright setup. Set `NODE_PATH` to the directory containing the Playwright package. The unit suite’s page fixture uses `CHROMIUM_BIN` with the headless shell. The onboarding Chromium script uses the full Chromium binary from Playwright or `CHROMIUM_BIN` when set. [Browser test setup](resume-workflow.md#reproduce)

```sh
export GOMAXPROCS=2 RAYON_NUM_THREADS=2
npm run typecheck
CHROMIUM_BIN=/path/to/headless_shell npm test
npm run build
node tests/onboarding.chromium.mjs
npm run build:firefox
npm run lint:firefox
FIREFOX_BIN=/path/to/firefox node tests/onboarding.firefox.mjs
```

Both browser fixtures use disposable profiles and dynamically assigned loopback ports. Chromium exercises the popup target, a key-free model catalog, voice/chat and shortcut settings, a declined site grant, manual import, the sample, settings links, reload and browser restart. Firefox exercises the guide, page reload, the sample without a provider and the memory and document links. Native permission dialogs, a physical microphone, and signed-in imports still need interactive testing.
