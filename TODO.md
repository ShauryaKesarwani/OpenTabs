# OpenTabs TODO

`[ ]` Pending · `[~]` In progress · `[x]` Done

See [PROJECT_BRIEF.md](PROJECT_BRIEF.md) for scope and acceptance checks.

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
- [ ] Verify host permissions and screenshot behavior across the target browsers.
- [ ] Compare Vercel AI SDK single-step calls with a direct provider adapter and record the choice and compatibility limits.

## Visible browser MVP

- [x] Build the fixture interaction from the floating assistant panel.
  - [x] Add the floating character, panel toggle, visibility setting and local fixture.
  - [x] Add a demo task control and status to the panel.
  - [x] Define and validate tool messages for inspecting and filling the fixture.
  - [x] Fill and verify the fixture using mock data without submitting it.
  - [x] Highlight verified targets and show a virtual cursor with a reduced-motion fallback. Verify in Chromium.
- [ ] Add validated tab tools and basic page navigation.
- [ ] Verify overlay behavior during navigation and on restricted pages.

## Agent MVP

- [ ] Add a bounded agent loop and typed provider interface with a deterministic mock.
- [ ] Checkpoint task state and handle cancellation, background restart and stale targets.
- [ ] Enforce destination-aware approval in the executor and test permission and prompt-injection cases.
- [~] Add BYOK through an OpenAI-compatible base URL. The direct adapter and settings are implemented. Verify a live provider before expanding providers.
  - [x] Add model discovery, a connection check, and separate or shared providers for STT and TTS. Verify with a localhost mock in Chromium.
  - [x] Show the selected chat model's advertised image-input support in Settings. Verify supported, unsupported and unknown in Chromium.

## Later milestones

- [ ] Add local profile and preferences, document retrieval, import previews, editing, deletion and export.
- [ ] Add opt-in passive learning, privacy controls and broader browser testing.
- [ ] Evaluate official ChatGPT sign-in and optional native companion and MCP integrations.
