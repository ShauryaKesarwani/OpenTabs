# Local application form workflows

The browser suite loads the built extension in disposable profiles and binds a scripted provider and fixture server to an ephemeral loopback port. It seeds synthetic current and archived résumés through the document library and drives the extension’s normal content-script messages for tasks and approvals.

- College checks a two-step transfer form, an approved write to the applicant’s email, a stale approval after its fieldset changes, numeric graduation year, missing GPA, a native file field and refusal to submit in résumé mode.
- Work checks current employment against an identically labeled reference field, a skills textarea and a drop area backed by an accessible native file input.
- Survey checks conflicting cities, two shared résumés, and a separate task that advances to feedback and uses explicit answers for a select, radio group, checkbox, date and textarea. The fixture tries to submit through the provider and declines the destination-scoped prompt.

The browser tools expose visible fieldset legends alongside canonical field labels and repeat the group in review prompts. A changed group invalidates the reviewed target. Native select labels use their accessible names, and upload snapshots and approvals use the same label for inputs named by `aria-labelledby`.

Both attachment checks inspect the pending picker, confirm both saved versions are offered and choose the current version. The test compares the file bytes read by the page’s own change handler, including Unicode and CRLF. Final-button clicks, DOM submit events and network submissions must all be zero.

Run from the repository root using Node 26.15.1. Chromium uses Playwright 1.59.1 from `NODE_PATH` with full Chromium. Firefox uses the repository’s `web-ext` and a local Firefox binary.

```sh
export GOMAXPROCS=2 RAYON_NUM_THREADS=2
npm run build
npm run build:firefox
NODE_PATH=/path/to/playwright/node_modules node tests/form-workflows.browser.mjs chromium
FIREFOX_BIN=/path/to/firefox node tests/form-workflows.browser.mjs firefox
```

The test driver advances the college and work steps as the user. Résumé filling covers reviewed text fields and attachments. The survey exercises other field types with answers supplied in a separate task. The drop-area check uses its native file input and its change handler. OS file pickers, trusted drag gestures and custom drop-only widgets are outside this coverage.

Verified on Chromium 147.0.7727.0 and Firefox 148.0.2 with all three workflows, 28 scripted agent decisions per browser and zero submissions.
