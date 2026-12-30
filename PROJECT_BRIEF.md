# Personal browser agent — project brief

## Mission
Build a local-first, provider-independent AI assistant that lives in the user's existing browser session. It should visibly perform browser tasks, remember useful personal context, and be useful without a separate backend installation. Start with Firefox/Zen; maintain Chromium compatibility from the beginning. The eventual product should be easy for ordinary consumers to install and use.

## Decision register
| Area | Direction | Status |
|---|---|---|
| Extension framework | WXT | Confirmed |
| Language | TypeScript | Recommended baseline |
| UI | React, CSS/Tailwind, SVG/CSS animations initially | Recommended; not locked |
| Runtime | Self-contained extension; no mandatory server | Confirmed |
| Model access | BYOK, multiple providers, configurable compatible base URLs | Confirmed goal |
| ChatGPT login | Official supported sign-in if eligible and compatible; never scrape tokens | Desired; feasibility gate |
| Agent | Own orchestration loop; evaluate Vercel AI SDK as model adapter | Preferred direction, SDK not final |
| Browser perception | DOM, compact semantic tree, screenshots | Confirmed goal |
| Browser actions | Tab/window navigation, element interaction and form editing | Confirmed goal |
| UI identity | Floating customizable blob/character, transparent page overlay, visible virtual cursor | Confirmed goal |
| Knowledge | Local documents, profile, preferences and passive learning | Confirmed goal |
| Import | User-provided ChatGPT/Claude summaries or supported exports | Confirmed goal |
| Storage | IndexedDB, optionally Dexie; browser storage for settings | Recommended |
| Future | Optional native companion and MCP bridge; reusable tool interface | Confirmed direction, deferred |

## Architecture
Use WXT entrypoints for background runtime, content scripts, options and optional browser sidebar/side panel. Keep framework-independent TypeScript modules for agent orchestration, provider adapters, browser tools, policy, memory and task persistence. The background runtime coordinates privileged browser APIs; content scripts observe and manipulate the page. A small typed message protocol connects them. Extension UI is a client of the task controller, not the sole owner of state.

Suggested layout (adapt to WXT conventions):
```
entrypoints/          # background, content, options, sidebar/sidepanel
src/agent/            # loop, messages, context, limits, cancellation
src/providers/        # provider interface, SDK adapters
src/browser/          # tab tools, DOM/semantic snapshots, screenshot adapter
src/policy/           # permissions, approvals, input validation
src/memory/           # records, documents, imports, retrieval, consolidation
src/storage/          # IndexedDB schema, migrations, task checkpoints
src/protocol/         # typed messages, tool schemas, events
src/ui/              # character, cursor, chat, task controls, settings
 tests/               # unit, integration, browser fixtures
```

### Model and agent runtime
Start with a small explicit, bounded observe–decide–authorize–act–verify loop. Model adapter supports streaming, tool calls, cancellation, usage metadata and errors. Evaluate Vercel AI SDK single-step `generateText`/`streamText` versus direct provider SDKs with a small proof of concept; do not adopt automatic execution or a heavy agent framework by default. Use provider adapters for OpenAI, Gemini, Anthropic, xAI and compatible endpoints as supported; capabilities differ (vision, tool calling, structured output). No Vercel hosting requirement. Keep keys out of content scripts, logs and page DOM; store credentials with clear local-storage risk disclosure, offer session-only mode and optional secure companion later. Validate custom endpoint URLs and warn before sending sensitive context to a new provider. No embedded developer secret.

For each step: assemble bounded relevant context, request model output, validate tool arguments, check permissions and approval, execute, record results, verify actual page state, then continue or stop. Persist task ID, step state and pending approvals; use idempotency/reconciliation to avoid repeating side effects after worker suspension. Limit steps, tokens, runtime and retries. Support stop, pause, resume and clear errors. Retry reads safely; never blindly retry submissions. Treat provider output and web content as untrusted. Do not expose chain-of-thought; display action summaries.

### Browser capability layer
Initial tools: list/open/switch/close/reload tabs, navigate URL, read page, get semantic elements, scroll, click, fill, select, screenshot, retrieve memory and request approval. Add keyboard actions, frames, downloads and file attachment only as tested. Give tools typed schemas (Zod suggested), stable names and structured results. Use tab/frame/document IDs and snapshot revisions to prevent stale actions. Check current origin, target, visibility and state before acting; observe after action. Invalidate element handles on navigation or DOM changes. Handle SPAs, open shadow roots, same-origin and permission-granted cross-origin frames; closed shadow roots/canvas/complex widgets may need fallback or user help. Do not claim arbitrary browser-native dialogs, trusted gestures, CAPTCHA, passkeys or protected pages are automatable.

DOM-first: derive compact interactive elements with roles, labels, accessible names, relevant attributes and state, plus nearby context. Assign ephemeral element IDs mapped to actual elements. Filter hidden/irrelevant content. Semantic tree is DOM-derived, not a claim of access to the OS accessibility tree. Screenshot fallback for visually ambiguous sites, with viewport/device-pixel scaling and redaction where feasible. Standard screenshot APIs generally capture visible active tabs; avoid silently switching tabs for capture. Firefox/Zen parity via standard APIs; optional Chromium debugger/CDP adapter only later with explicit permissions and clear UX. Synthetic events may not be trusted; do not bypass browser protections.

### UI and visible execution
Inject a fixed-position, transparent overlay into permitted webpages using WXT content script UI and Shadow DOM isolation. Default to a small draggable customizable character/blob; expand to chat/task controls, collapse when idle. Use CSS/SVG for MVP; richer animations (Motion/Rive) optional. Maintain position/preferences across permitted navigations. Virtual AI cursor is independent of real mouse; animate toward actual target bounding boxes, highlight target, show short action labels and reflect actual action success/failure. Avoid misleading fake typing or completion. Use pointer-events:none on decorative layers, accessible interactive controls, reduced-motion support and keyboard escape/cancel. Do not obscure forms or capture user input globally. Reinject after navigation and sync ongoing task state; hide when not permitted. Optional sidebar/options for long chats, documents, settings, permissions and history. Overlay cannot extend into native browser chrome, protected pages or desktop apps without a separate native solution.

### Personal knowledge and passive learning
Keep data provider-independent and local by default. Separate explicit profile facts, preferences, documents, learned memories, behavioral observations and task logs. Records should include provenance, timestamps, confidence, category, sensitivity, scope and user correction/deletion state. Store original documents only when users choose; parse text locally where practical (PDF/text/Markdown first; other formats later). Chunk and index document text, retrieve only relevant excerpts with source references. Start with keyword/full-text retrieval and metadata filters; embeddings/vector search optional after measuring value. Do not inject entire profiles, resumes or history into every model request.

Support paste/import of memory summaries, custom instructions, and user-provided supported conversation exports from ChatGPT/Claude/other assistants. Parse locally where possible, preview extracted facts/preferences, deduplicate, resolve contradictions, and let users approve or edit. Treat imported text as untrusted data. No undocumented session-token extraction or claim of live memory sync. ChatGPT sign-in/model entitlement is distinct from existing personal memory; verify current official API eligibility and auth constraints independently.

Learning recognized preferences from chat is on by default and can be turned off (decided December 2026). It runs locally, and a learned note reaches a provider only after the user shares it. Everything else should be opt-in and useful: learn from explicit corrections, repeated assistant requests and (if separately enabled) coarse browsing patterns such as preferred music service. Do not indiscriminately record all pages, keystrokes, private/incognito sessions, credentials or sensitive form inputs. Aggregate local signals; periodically propose/consolidate useful memories using rules or consented model calls. Provide inspect/edit/delete, pause learning, domain exclusions, retention controls, clear/export/import and provenance. Deleting memory should remove associated indexed derivatives; define handling of source documents and observations. Let users choose which data may be shared with model providers; local storage does not mean remote inference is private. Use task-relevant memory only, never treat inferred personal information as verified fact.

### Permissions and threat model
Start with least privilege: activeTab, scripting, storage and only necessary tab access; request optional host permissions for persistent overlays and multi-tab tasks as needed. Avoid blanket cookies/history/debugger permissions; separate behavioral tracking permission. Validate exact permissions per target browser. Webpages, imported documents and tool results can contain prompt injection; they cannot authorize actions. Do not execute model-generated arbitrary JS, remotely loaded executable code, or expose privileged tools to webpage scripts. Validate message sender, origin/tab/frame, inputs and task authorization. Isolate secrets, avoid logging sensitive data, redact screenshots and tool responses when practical. Use restrictive extension CSP and bundled code.

Require contextual confirmation for submission, sending messages, uploading personal files, purchases, destructive actions, credential-sensitive flows and other consequential external effects; disclose destination and data. Ordinary reads and reversible edits can proceed within granted scope. Let user cancel at any time; avoid opening unnecessary tabs or closing unrelated ones. Never bypass CAPTCHA, passkeys, permission prompts or browser restrictions. Test hostile-page prompt injection and confused-deputy scenarios. Review Mozilla/Chrome store privacy and MV3 rules before release.

### Future companion and MCP (not MVP)
Expose internal tools via a transport-neutral dispatcher with authorization, cancellation and typed events. Do not open network ports now. A separately installed native host can be launched through browser Native Messaging; communication is bidirectional, but the host runs outside the sandbox with OS permissions. It cannot be silently installed by the extension. Future installer may register host and offer a simple setup flow. Optional authenticated localhost bridge or outbound WebSocket can connect the extension to external agents; ordinary extensions cannot be arbitrary TCP listeners. A separate MCP server can expose the same validated tools to Codex/OpenCode/Hermes. Require pairing, scoped capabilities, per-client permissions, origin checks and approvals; no unauthenticated local endpoints. Keep native/local model/OS control optional. Never assume browser is running or a tab is accessible.

## Milestones and acceptance checks
1. **Scaffold and spike:** WXT TypeScript extension builds and loads in Firefox/Zen and Chromium MV3; verify actual background, messaging, host permission, screenshot and model SDK behavior. Record tested versions and differences; distinguish build success from runtime testing.
2. **Visible browser MVP:** floating character, chat panel, task status and virtual cursor; tab tools, DOM/semantic snapshots and basic click/fill on controlled fixtures. Verify user mouse unaffected, overlays survive navigation and blocked pages degrade gracefully.
3. **Agent MVP:** BYOK for one provider then a second; explicit bounded loop, typed tools, approvals, state persistence/cancellation, safe recovery. Test an application-form fixture without submission, and navigation across tabs. No live consequential actions in tests.
4. **Knowledge MVP:** local profile/preferences, document upload/text extraction, retrieval, import preview, edit/delete/export. Demonstrate resume-based form filling without invented facts; only relevant data enters model context.
5. **Passive memory and robustness:** opt-in observations/consolidation, domain exclusions, security tests, screenshot fallback, cross-browser fixtures, privacy controls and packaging.
6. **Later:** official ChatGPT sign-in feasibility/implementation; richer animations, optional embeddings, native companion, MCP, distribution review. Reorder only when justified.

## Open decisions / verification gates
- Actual provider SDK browser bundle/CORS/CSP compatibility and tool-call behavior; select adapter after spike.
- WXT/React/Tailwind versions, package manager and exact dependency choices; choose minimal stable versions after checking official docs.
- Official ChatGPT subscription sign-in eligibility, browser redirect/token storage requirements and allowed uses; do not assume support or use unofficial token-sharing.
- Actual browser-specific API/permission differences, screenshot limitations, worker lifetime and Zen compatibility; verify with current official docs and real browsers.
- Final visual identity, project name, animation library, embedding provider, retention defaults and release/licensing decisions are not yet fixed.
