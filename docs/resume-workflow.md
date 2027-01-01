# Local resume workflow

## Owner review

1. Use a disposable browser profile. Open Settings → Documents and add a synthetic UTF-8 text file containing the lines below. Choose a copy, extract text, inspect the proposed USERINFO fields, check “This is my resume” and save. Check that sharing is off. Enable sharing on this document only.
2. In Settings → Memories enable profile learning if desired. “My major is Aviation” creates a local USERINFO suggestion after a completed chat. “I prefer bullet points” plus three other completed turns in the same chat creates a PREFERENCES suggestion with default chat learning. Review each before turning on “Use in chats”. A separate opt-in suggests new tabs after a request ending in “in a new tab” actually opens one. Only the fixed preference is saved by this signal.
3. Run the synthetic Chromium test below to exercise the real extension with its isolated settings, provider and non-submitting pages. Inspect the approval and result assertions in tests/resume.chromium.mjs. The script creates and removes its own temporary profile. To review the fill behavior, look for the college, work and survey loop and its request checks.
4. Revoke sharing or delete the document in Settings. Resume fields are part of the document and disappear with it. Separately learned chat records remain editable and deletable under Memories.

```text
University: Example Academy
Employer: Sample Lab
Industry: Robotics
Never send this paragraph.
```

## Scope

The importer recognizes single-line, colon-separated fields listed in src/documents/profile.ts. Review is all-or-none per document. Duplicate labels are skipped. More than one shared resume makes the choice ambiguous. If you delete a shared resume while several are shared, the others become private in the same transaction. Enable the intended one again. A pending field edit is tied to the original document ID and sharing revision, even if another copy has the same value. Text extraction, including PDF layout, may not preserve these lines. Unmarked documents retain ordinary keyword sharing, except a resume the user names (see Ordinary resumes). Marked resumes bypass generic excerpt search. A profile request can disclose a compact filename, short ID and field-name index. Matching fields are selected locally from the request and, during resume fill, up to 40 unfilled textbox labels. At most eight values of 100 characters each are included per decision. Already shared chat and page context remain subject to the existing controls.

Use an explicit request such as “Fill this application from my resume. Leave gaps blank. Attach my resume.” The extra write checks apply to fill, complete or populate requests naming a resume, résumé or CV. They require one shared source, an exact matching native text field and value, and destination review for each write. Approvals cannot submit. Missing or conflicting values require user review. Other requests retain ordinary browser policy. Resume fill excludes generic chat notes and ordinary document excerpts. Chat suggestions help with other recall but cannot authorize resume writes. Attachments use the existing one-use picker for visible, labeled, empty file inputs, including drop areas backed by such inputs. Custom drop-only widgets and native picker automation are unsupported. A site can read input or upload files immediately on change.

Local document lookups in planning and attachment selection retry transient database failures up to three attempts with 50/100 ms backoff. A four-second timeout per attempt, permission denial or exhausted retries ends the read. Reopen Documents, check saved data and review existing page changes before retrying. No action is replayed by this helper.

## Ordinary resumes

When no marked resume is shared, `src/documents/resume.ts` handles requests that name a resume, and short follow-ups to one. It picks the single shared document whose filename looks like a resume, or whose text has at least two of education, experience and skills. The provider receives up to 20 passages in order, including contact details. Several matches are reported as ambiguous, and a missing or unshared resume is reported without its name. “Resume the video” and attach-only requests share no resume text.

The strict write checks above do not apply. Each typed or selected value needs review unless the user wrote it in this chat, and the review flags typed text that is not in the resume word for word. Turning sharing off blocks a pending edit.

## Reproduce

Use Node 26.15.1 for the complete suite. Node 24.19.0 lacks the typed-array Base64 method used by the existing speech test. Install Playwright 1.59.1 outside the repo, set NODE_PATH to its node_modules, install its Chromium and Firefox binaries and point CHROMIUM_BIN at its headless_shell **only for npm test**. Use the full Chromium for the Playwright extension tests.

```sh
npm ci
npm run typecheck
CHROMIUM_BIN=/path/to/headless_shell npm test
npm run build
npm run build:firefox
npm run lint:firefox
node scripts/retrieval.mjs
node tests/documents.chromium.mjs
node tests/resume.chromium.mjs
FIREFOX_BIN=/path/to/firefox node tests/suspension.firefox.mjs
```

Chromium 147.0.7727.0 restarts with a persistent profile before recall. The test drives the extension message protocol in the isolated content world and the actual options UI. A scripted loopback provider uses recalled values. GPA is a false page claim, verified blank even when the mock attempts to type it. The test compares attached file contents, interrupts a multi-step task by closing the worker while a question is pending, and tries stale replies against the restarted worker. It checks the checkpoint, request count and page input events. It also revokes sharing during approval.

Firefox 148.0.2 runs a temporary extension copy with fixture grants and the real document library. It waits 45 seconds on an attachment approval and checks that the background instance changed, the answer is rejected, no file appeared and there was one provider call. This is actual idle suspension. Chromium uses forced worker termination. Neither verifies an operating-system crash mid-write. Full browser restart clears session tasks and approvals. Start a fresh task after checking the page. No live submission, account login or provider call is needed.
