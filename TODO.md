# OpenTabs TODO

`[ ]` Pending · `[~]` In progress · `[x]` Done

See [PROJECT_BRIEF.md](PROJECT_BRIEF.md) for scope and acceptance checks. The [workflow review](docs/workflow-review.md) records local verification and remaining gaps.

## Scaffold and compatibility

- [x] Scaffold the WXT extension with React, strict TypeScript and Zen/Firefox and Chromium MV3 build targets.
- [x] Add the toolbar background check with a typed request and reply.
- [x] Load the temporary add-on in Zen and see the floating character on the local fixture.
- [x] Verify the shortcut, launcher, provider settings, chat and mic in Zen 1.26b with a localhost mock and fake audio.
- [x] Verify automatic startup with `dev:firefox:temp` in a fresh headless Zen 1.26b profile on Linux and verify `dev:firefox` builds for manual loading with WXT 0.21.5.
- [x] Verify the development popup and settings render in Zen 1.26b while the Vite fixture server is running.
- [ ] Smoke-test the Firefox development commands on Windows.
- [ ] Verify a live provider and physical microphone in Zen.
- [x] Run the extension in Chromium and verify the popup, background check and fixture overlay.
- [x] Verify masked PNG previews and safe denials in Chromium and Firefox ([screen checks](docs/screen.md)).
- [ ] Verify native optional host and data-consent dialogs and repeat the screenshot checks in Zen.
- [ ] Compare Vercel AI SDK single-step calls with a direct provider adapter and record the choice and compatibility limits.

## Visible browser MVP

- [x] Build the fixture interaction from the floating assistant panel.
  - [x] Add the floating character, panel toggle, visibility setting and local fixture.
  - [x] Add a demo task control and status to the panel.
  - [x] Define and validate tool messages for inspecting and filling the fixture.
  - [x] Fill and verify the fixture using mock data without submitting it.
  - [x] Highlight verified targets and show a virtual cursor with a reduced-motion fallback. Verify in Chromium.
- [x] List and switch permitted tabs and navigate to approved HTTP(S) pages.
- [x] Look up tabs on demand, with title/site search, recent ordering, pagination and suspended-tab filtering.
- [x] Expose upload labels without filenames, report limited snapshots and support date fields and native dropdown selection with revalidation.
- [x] Use generic, compact page tools: viewport, forms, interactive elements, visible text, paginated full text and article extraction. Count the current page once and include up to nine other recently used loaded tabs with permission. Keep broader search paged.
- [x] Default to Send with page, remember Chat only and keep a permission page for outstanding native browser grants.
- [x] Offer one optional cross-site setup for tab access and a lightweight right Ctrl shortcut. Verify registration with granted Chromium permissions.
- [x] Keep the WXT React toolbar with initial sizing, New chat and History. Compare development and built popup rendering in Firefox.
- [ ] Verify Google results, Skyscanner redirects, airport/date pickers and cold popup timing in the affected Zen profile.
- [x] Add per-site right Ctrl hold, Enter to send and Shift+Enter for a new line.
- [ ] Verify overlay behavior during navigation and on restricted pages.
- [x] Refresh the panel, settings and popup with one dark theme. Shrink the character and give it eyes for idle, listening, thinking, reading, moving, typing, waiting, done and failed.
- [x] Open with a shape-shifting voice bubble driven by the microphone. Typing or the keyboard icon turns it into the chat. Verify in Chromium with fake audio.
- [ ] Stream speech while the user talks, if the provider allows it, and show the words live. Today one recording is sent after a 1.5 second pause. Check which speech services accept a live stream from an extension without exposing the key, and keep the current recording as the fallback.
- [x] Make the shortcut changeable in Settings and apply it to open tabs.
- [ ] Tune the end-of-speech pause and noise level with a physical microphone.
- [ ] Try asking for the microphone once instead of on every site, by recording in the toolbar popup. See the [experiment notes](docs/microphone.md).
- [ ] Add a right-click menu on pages with options that depend on the target: ask about this page, explain or translate the selection, summarize a link, search for an image, fill this field, save the selection as a preference. Send only the clicked target and route every action through the same approvals.
- [x] Drag and throw the character, keep its place and open panels towards the free side. Add a right-click menu with New chat, History, Model, Settings and Hide.
- [x] Keep a voice conversation going: listen, reply aloud, listen again, with Stop and Type. Answer questions by voice.
- [x] Obsidian theme with the sky blue character, eased fades instead of springs, and full text on hover.
- [ ] Move the character aside when it covers the active field, and offer looks to choose from.
- [x] Show a virtual cursor, action label and target outline for typing, clicking, selecting and searching. Recheck the element after the animation.
- [ ] Add cursor failure states and keyboard cancellation while focus is outside the panel.
- [ ] Add reload and scoped close-tab actions with revalidation. Keep unrelated tabs untouched.
- [ ] Investigate native Zen, Firefox and Chrome split views for named tabs. Detect per-browser API support and explain when manual placement is needed.
- [x] [Unload a single verified static tab](docs/tabs.md) after approval. Ask on ambiguity and protect active tabs, media, unsaved work and uncertain states.
- [ ] Handle SPA changes, open shadow roots, frames with explicit access, downloads and unsupported widgets. Document handoffs for protected pages, CAPTCHA and native dialogs.
- [x] Add active-tab-only screenshot fallback with scaling, field masking, vision checks and one-time preview approval.

### Cosmetic

- [ ] Change the bot's characters.
- [ ] Change the colour of the circle around the bot to green or red.
- [x] Add a theme choice in Settings: Obsidian, Charcoal, Gunmetal and Jet black, or Pearl, Marble, Lavender and Parchment. It applies to open pages at once.
- [x] Redesign questions and approvals: a small label, the question in larger text, then equal buttons.
- [ ] Check all eight themes, the floating speech text over light and dark pages, and the question card in Chromium and Zen. Rerun the tests for this change.
- [x] Try showing response text or text indicating the bot's current state as a shadow behind white floating text.
- [ ] Replace sudden text switches with smoother word-by-word filling.
- [x] Change the character blob's colour because it looked scary. Samples were compared and the sky blue robot is back.

### Non-cosmetic

- [x] Support visible-tab screenshot requests through the existing permission and preview flow. Verify a [masked synthetic PNG](docs/screen-sample.png).

## Agent MVP

- [x] Add a bounded agent loop, typed decisions, questions, todos and deterministic mock checks.
- [x] Checkpoint task progress and stop safely on cancellation, navigation, worker restart and stale targets.
- [x] Verify the second local page stays untouched after interrupting the demo.
- [x] Drive tasks in the worker across page loads, route changes and new tabs. Run ordinary steps automatically and require approval by action risk (`src/agent/policy.ts`).
- [x] Batch tool calls, keep element-bound IDs, observe after every step and replace the 12-step limit with 120 steps and repeat detection.
- [x] Follow overlay inputs, reformatted dates, background-window focus and loading indicators. Cover them in the DOM fixture in Chromium and Zen.
- [x] Pause at human checks and continue once the user completes them.
- [x] Run all 17 benchmark scenarios in Chromium and Zen 1.28b.
- [ ] Add the Zen benchmark runner (WebDriver BiDi) to the repository.
- [ ] Verify BookMyShow showtimes and seats, and Google Flights fares in Zen, in a normal profile. The sites declined the automated test browsers.
- [x] Click by position on canvases and same-origin frames, guided by screenshots. Verify with a canvas game in the fixture.
- [ ] Try a canvas seat map and Minesweeper with a live vision model.
- [x] Remove site-specific flight and film code. Keep that knowledge in editable skills.
- [x] Let the model choose read levels, read several pages in parallel, and repair or explain malformed tool calls.
- [x] Ask for missing tab, site and screen access during a task. The native prompts still need a check in Firefox and Zen.
- [x] Add redacted console diagnostics for provider, tool, target, route and handoff failures.
- [x] Restrict model tool targets to compatible IDs. Run literal searches locally and verify blank and prefilled `search hello` with a hidden duplicate and a visible arrow.
- [x] Discover labeled icon buttons and comboboxes, add targeted key actions and run native Search clicks and Enter through the same executor.
- [ ] Verify a complete Google results → travel site → flight results run on a profile with access. Both live sites presented CAPTCHA challenges on the VPS.
- [x] Press any key, combination or sequence without a review. Enter or Space on a risky control still asks, like a click.
- [x] Report playback state, list faded player controls and drop a second play/pause toggle. Verify on a fixture and live YouTube in Chromium.
- [ ] Verify YouTube playback in Zen, including sound blocked before the first click on the page.
- [ ] Enter fullscreen on request. Browsers refuse it from scripted keys, so try a button in the panel or a fullscreen browser window.
- [x] Open directly after cross-site setup and verify the compact listening orb, synthetic voice-to-task and SPA read in Chromium.
- [~] Expand hostile-page and permission-revocation tests. Mocked revocation and stale approvals are covered. Verify native Firefox data grants.
- [x] Continue approved navigation and tab switches using expiring handoffs. Preserve automatic search continuation across tracking-only redirects.
- [x] Save incomplete requests in the background. Restore the open panel and conversation across reloads and foreground tabs. Verify Firefox history after reload and Chromium automatic continuation.
- [x] Submit searches with Enter through the page’s own form. Benchmark automatic arrival, reload and history on a controlled fixture.
- [x] Reopen the panel on permitted destinations and carry bounded conversation context across same-tab navigation, new tabs and switches. Verify with a Chromium mock provider.
- [x] Return stale targets to the model with a fresh page before dispatch.
- [x] Retry dropped History reads, isolate malformed entries and test session history in Firefox and Chromium.
- [ ] Confirm History on the affected profile and exercise dynamic travel widgets on live sites.
- [x] Support multiple provider response shapes, report specific validation failures and request one corrected response before dispatch.
- [x] Match flight fields, delayed airport suggestions and departure days in a controlled fixture. Test the Mumbai → Kolkata direction and a misleading Muli option.
- [x] Stop on an unconfirmed edit or upload and reject old approvals across navigation, worker restart and tab changes. Check navigation outcomes before continuing.
- [ ] Test operating-system crashes and recovery during other consequential effects before expanding the supported actions.
- [x] Run a repeatable local benchmark for task completion, wrong actions, provider calls and latency (`scripts/benchmark.mjs`).
- [ ] Benchmark live provider accuracy, cost and latency against the same fixtures before adding reasoning or hybrid routing. Compare indexed targeting with a second planning model only with separate destination consent.
- [x] Show last-call token use and remaining context from reported usage and model limits, with labeled estimates and manual window settings.
- [x] Shorten page observations, add page detail levels and targeted reads, and compact old steps and chat by age and model window.
- [ ] Measure whether a model-written summary of long tasks beats the rule-based compaction.
- [x] Bound agent requests and retries, carry reservations across handoffs, and test safe interruption in Chromium and Firefox (docs/resume-workflow.md).
- [ ] Make simple tasks feel instant. Some now take 1–2 minutes of thinking. Target: under 1 second for actions that need no model, and about 2 seconds to the first action otherwise.
  - [ ] Measure a slow run first. Split the time into speech, model, retries and page settling, using the `provider` and `provider.retry` traces. Waits after a rate limit can look like thinking.
  - [ ] Run clear commands without a model, as `search …` does now: play, pause, mute, scroll, back, and open or switch to a tab.
  - [ ] Send a low reasoning setting for simple steps where the model supports it. None is sent today, so the model's default applies. Raise it after failures.
  - [ ] Offer a separate fast model for simple steps, with consent for its provider.
  - [ ] Stream replies, and start the first tool call once it is complete and valid.
  - [ ] Shorten requests for simple commands, and confirm that prompt caching works.
- [ ] Reconcile token estimates against model-specific tokenization.
- [ ] Extend destination-aware approvals to consequential tools only after controlled fixture coverage (submissions, sending, purchases, destructive actions and sensitive flows).
- [~] Add BYOK through an OpenAI-compatible base URL. The direct adapter and settings are implemented. Verify a live provider before expanding providers.
  - [x] Add model discovery, a connection check, and separate or shared providers for STT and TTS. Verify with a localhost mock in Chromium.
  - [x] Show the selected chat model's advertised image-input support in Settings. Verify supported, unsupported and unknown in Chromium.
  - [x] Label discovered STT and TTS models with supported, unsupported or unknown.
  - [x] Add Groq Whisper and Orpheus capability defaults, speech presets for Groq, OpenAI and Gemini, and native dropdown contrast styling.
  - [x] Refresh settings with section navigation, common chat providers and custom endpoints.
  - [ ] Verify live Groq and Gemini speech formats, key permissions and model availability.
  - [x] Add read-aloud choices like Hermes Agent: device voices, ElevenLabs, Gemini, Grok, Groq, Mistral, MiniMax, OpenAI and compatible or local servers, with voice, speed and a test button.
  - [ ] Test each speech service with a real key.
  - [ ] Replace the OpenAI speech preset before those models retire on 6 January 2027.
  - [x] Show Vision, STT and TTS badges together in settings and chat. Keep the selected chat model’s reported capabilities across reloads.
  - [x] Verify Firefox development CSS maps, demo fill and opening the document library on the local fixture.
  - [ ] Recheck reported demo and Documents failures in the affected Zen profile after refreshing the temporary extension and fixture.
  - [ ] Verify a second provider, session-only keys and endpoint-change warnings before sharing sensitive context.

## Knowledge MVP — local memory and files

- [x] Save explicit local memories with opt-in retrieval, editing, deletion and JSON export.
- [x] Add a document library accessible from the assistant. Pick or drop PDFs, images, UTF-8 text and Markdown. Preview storage choices before saving.
- [x] Keep original bytes in IndexedDB only by choice. Separate metadata, sources and chunks, verify changed references, and delete related records together.
- [x] Offer local file references with an optional location hint. Use a browser handle where available; require reselection and identity verification if access is unavailable. A path alone is not a read grant.
- [x] Extract PDF/TXT/Markdown locally. Retrieve up to three keyword-matched excerpts with filename and chunk references from individually shared documents. Verify deletion and revocation.
- [x] Attach a selected document once to an explicitly reviewed destination and file field. Test on a local non-submitting fixture.
- [x] Report occupancy without field values and offer a private saved-copy picker in chat with destination and field confirmation.
- [x] [Back up and restore documents](docs/documents.md#backup-and-recovery), show usage and quota, confirm clearing, skip duplicates, preserve versions, reselect references and verify rollback on simulated quota failure.
- [ ] Test handle permission renewal, moved/renamed files, native Firefox restore UI, actual disk exhaustion, migration and large libraries in each browser.
- [ ] Add optional local OCR for images and scanned PDFs, page numbers, document categories, sensitivity and expiry. Identify outdated résumés and transcripts before reuse.
- [x] Fill forms from an ordinary shared resume without labeled lines, with a review for each value (docs/resume-workflow.md).
- [x] Keep reviewed resume USERINFO with its source, separate chat facts from PREFERENCES, test restart recall, three synthetic forms, revocation and one-use attachment.
- [~] Separate confirmed profile facts, preferences, learned suggestions, evidence documents, observations and task logs. Track source, timestamps, confidence, category, scope, sensitivity and correction/deletion history.
- [~] Preview and approve fact extraction from résumés, transcripts and free text. Resolve duplicates and contradictions. Preserve links to source passages and let users keep or remove the source independently.
- [x] Verify [college, work and survey forms](docs/form-workflows.md) with repeated labels, gaps, competing resumes, exact attachment bytes, stale field groups and zero submissions in Chromium and Firefox.
- [ ] Evaluate automatic file recommendations, malicious documents and custom drop-only widgets. Keep version choice under user control.
- [ ] Add provider- and domain-specific sharing controls and a per-task context preview. Check consent again when a document, provider or task changes. Exclude credentials and avoid sending complete profiles or documents.
- [x] Import preferences from ChatGPT or Claude: one prompt in a new tab, capture of the marked answer, local filtering, review, then save. Offer a prompt to copy into any other assistant. Verify with a stand-in page.
- [ ] Verify the import with signed-in ChatGPT and Claude accounts. Both page layouts can change.
- [ ] Add import of custom instructions and supported ChatGPT/Claude export files, and review conflicts with saved notes. No unofficial live sync.
- [x] Run the synthetic IndexedDB retrieval benchmark at 12, 100 and 500 documents (docs/retrieval.md).
- [ ] Measure retrieval relevance and indexing latency with large document sets. Add metadata filters and evaluate embeddings only if keyword retrieval falls short.

## Learning while using OpenTabs

- [x] Verify editable personality, learning cadence, site controls, commands and a local dated journal across restarts. See [learning](docs/learning.md) and the [Hermes source review](docs/hermes-reference.md).

- [x] Learn recognized chat preferences locally every four turns by default. This has been enabled by default since December 2026. Store suggestions privately and allow inspection, editing, sharing and deletion.
- [x] Add separate opt-ins for first-person chat facts and a requested new-tab preference without page content or history.
- [x] Block excluded sites, suppress a deleted or corrected signal, invalidate stale reviews and check memory and document deletion after restart.
- [ ] Add a separate opt-in for coarse browsing preferences and configurable retention limits.
- [ ] Aggregate minimal local evidence, e.g. repeated choices of a music service. Never record arbitrary page histories, keystrokes, credentials, private windows or sensitive form contents.
- [ ] Propose memories with evidence and confidence. Let users accept, edit, reject or suppress suggestions. Inferred information cannot authorize actions or become a confirmed application fact automatically.
- [ ] Consolidate duplicate observations locally on a bounded schedule. Ask before sending excerpts to a model. Support inspection, correction, deletion, export, import and clearing observations, derived indexes and related suggestions.
- [~] Pause, exclusions, correction, restart, private-source validation and generated-choice injection are covered. Exercise a real private browser session and configurable expiration.

## Onboarding

- [x] [Guide the first run](docs/onboarding.md) in seven resumable steps to connect a provider, choose voice or chat, allow site access, set the shortcut, import preferences from ChatGPT or Claude, and try one safe sample task.
- [x] Rewrite the README for users, move reference detail to [usage](docs/usage.md) and [setup](docs/setup.md), and record [repeatable demos](scripts/record-demos.mjs).
- [ ] Record the YouTube demo through playback on a home connection. YouTube asked this server for a human check.
- [x] Explain each setup permission before its browser prompt. Let users skip and return to any step from Settings.

## Open extension standard

OpenTabs is meant to be an open base that people extend for their own browser work.

- [ ] Define a versioned skill format: a readable file with a name, matching sites, instructions, inputs and allowed tools. No remote code. Show it for review before install.
- [x] Write, import, export, enable and delete skills and custom instructions in Settings. A skill cannot grant permissions or skip approvals.
- [ ] Load plugins in three ways. Today up to three matching skills are sent in full, and the model cannot see or request the others.
  - [ ] **Always loaded:** full instructions in every request, for the few skills the user marks this way. Show their context cost.
  - [ ] **On demand:** always list each enabled skill's name and description, and add a `load_skill` tool that fetches the full instructions when needed. Keep them for the rest of the task.
  - [ ] **Site tools:** offer extra tools only while the tab is on a matching site, and swap them when the site changes. Define them as data that runs existing actions and checks, never remote code, with the same approvals. Recheck the site before each call, and change the list only on a site change so providers can keep caching it.
  - [ ] Start with YouTube. Skill: how the player works and how to tell an ad from the video. Tools: `play`, `pause`, `seek`, `mute`, `captions`, `speed`, `theatre` and `next`, each reading `media` first and confirming the result, so `play` never pauses. Add `fullscreen` once it works.
- [ ] Design plugins that bundle skills and connections, with declared permissions, a version and a source. Agree on the design before building, including what store rules allow.
- [ ] Connect to MCP servers over HTTPS as a client, with a permission per server, visible tool names, approval by risk and separate consent for page data.
- [ ] Work in one tab while the user browses another. Show any question, approval or result in the tab the user is on, name the tab it belongs to, and recheck the target before acting. Fall back to the toolbar badge or a notification where OpenTabs has no access. Check what background tabs limit, such as timers, focus and screenshots.
- [ ] Run approved skills in the background on a schedule or trigger, in their own tab, with a visible log, a stop control and the same approvals.
- [ ] Publish the format, a sample skill and a contributor guide, and add contract tests for third-party additions.

## Later integrations and release

- [ ] Evaluate a small WebAssembly Linux environment for local work, including isolation, resource cost and browser compatibility.
- [x] Review OpenAI and OpenCode auth docs, add OpenCode Console API preset and mock missing, rejected and unauthorized keys (docs/provider-access.md).
- [ ] Obtain provider-approved client registration, redirects and inference entitlement before implementing account sign-in.
- [x] Add one local alarm with optional recurrence, missed-run handling, toolbar badge and opt-in unfinished-chat nudges.
- [ ] Explore meeting alerts, time zones, notification consent and scheduled task execution.
- [ ] Evaluate an optional native companion and authenticated MCP bridge with pairing, per-client scopes and the same executor approvals. No mandatory backend or unauthenticated listeners.
- [~] Publish [releases](docs/releasing.md) from a version tag: a Mozilla-signed Firefox build with automatic updates, a Chromium zip, and one command that installs and updates it.
  - [ ] Run `tests/install.test.mjs` on Windows and Linux, then publish the first release and check the Firefox install link.
  - [ ] Check an automatic Firefox update and a Chromium update with the second release.
- [ ] Choose a license.
- [ ] Submit to the Chrome Web Store once stable.
- [ ] Run cross-browser packaging, extension-store disclosure, CSP, dependency, privacy, licensing and distribution reviews. Verify accessibility and real browser permission prompts.
