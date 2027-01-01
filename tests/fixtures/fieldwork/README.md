# Fieldwork product-design sample fixture

This is the fictional Fieldwork careers page used for the OpenTabs demo video. The company, the Student careers header, the Summer 2027 Product Design Intern listing (Remote, 12 weeks, Paid), the Northlake College resume and all form values are invented. The page has no submission endpoint: its Content Security Policy includes `form-action 'none'`, the form never sends a request, and **Review application** only shows a local draft screen. The fixture has no external assets, fonts, scripts or network calls.

## Files

- `index.html` — self-contained listing, application form and draft review screen.
- `Design-Resume.txt` — fictional companion resume for Northlake College.
- `capture.mjs` — loopback server and Playwright capture script for PNG stills and an optional GIF.

## Serve and open locally

From the repository root, either use the existing fixture server:

```sh
npm run fixture
```

and open <http://127.0.0.1:4173/fieldwork/>, or serve the fixtures directory directly:

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory tests/fixtures
```

and open <http://127.0.0.1:4173/fieldwork/>. Opening `tests/fixtures/fieldwork/index.html` directly in a browser also works; loopback is recommended for captures.

The demo flow is **Start application** → fill `University`, `Major`, `Skills` and `Resume` → **Review application** → draft screen. Sample values are `Northlake College`, `Interaction Design`, `Figma, prototyping, user research` and `Design-Resume.txt`. **Edit details** returns to the form.

## Capture PNG and GIF

Install Playwright outside the repository as described in [docs/setup.md](../../../docs/setup.md), then run from the repository root:

```sh
export NODE_PATH=/path/to/node_modules
node tests/fixtures/fieldwork/capture.mjs --out /tmp/fieldwork-captures
node tests/fixtures/fieldwork/capture.mjs --out /tmp/fieldwork-captures --gif
```

The script serves the fixture on `127.0.0.1`, builds the draft without submitting anything, and writes:

- `01-listing.png` — listing screen
- `02-application-empty.png` — empty application form
- `03-application-filled.png` — filled form with the fictional resume attached
- `04-draft-review.png` — review draft screen
- `fieldwork.gif` — the same flow when `--gif` is passed (requires `ffmpeg`)

Pass `--headed` to watch the browser. `--out` defaults to `tests/fixtures/fieldwork/captures`; those generated files are not meant to be committed. For captures with the real OpenTabs extension, load a build from `npm run build` in a disposable profile and point it at the same loopback URL; the existing [demo recorder](../../../scripts/record-demos.mjs) shows the Xvfb and `ffmpeg` pattern used for README GIFs.
